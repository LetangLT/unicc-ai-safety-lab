from django.contrib.auth import authenticate
from django.shortcuts import get_object_or_404
from django.db import DatabaseError, OperationalError
from django.db.models import Count
from django.db.models import Q
from time import perf_counter
from openai import OpenAI
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .models import AuditLog, InputBundle, JudgeResult, ModelRuntimeConfig
from .serializers import (
    CouncilDecisionSerializer,
    InputBundleSerializer,
    LoginSerializer,
    JudgeRunSerializer,
    JudgeResultSerializer,
    ModelRuntimeConfigSerializer,
    RegisterSerializer,
)
from .services import run_bundle


def _db_error_response(exc):
    message = str(exc).lower()
    if "unknown column" in message or "no such column" in message:
        detail = "database schema is out of date, please run migrations"
    elif "can't connect to server" in message or "connection refused" in message:
        detail = "database connection failed, please check mysql service and connection settings"
    else:
        detail = "database operation failed"
    return Response({"detail": detail, "raw_error": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)


class BundleListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            q = (request.query_params.get("q") or "").strip()
            bundles = InputBundle.objects.order_by("-id")
            if q:
                criteria = (
                    Q(tool_name__icontains=q)
                    | Q(owner_team__icontains=q)
                    | Q(purpose__icontains=q)
                    | Q(application_scenario__icontains=q)
                )
                if q.isdigit():
                    criteria = criteria | Q(id=int(q))
                bundles = bundles.filter(criteria).distinct().order_by("-id")
            bundles = bundles[:100]
            return Response(InputBundleSerializer(bundles, many=True).data)
        except (OperationalError, DatabaseError) as exc:
            return _db_error_response(exc)

    def post(self, request):
        try:
            serializer = InputBundleSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            bundle = serializer.save(submitted_by=getattr(request.user, "username", "") or "")
            AuditLog.objects.create(action="bundle_created", target_type="InputBundle", target_id=str(bundle.id))
            return Response(InputBundleSerializer(bundle).data, status=status.HTTP_201_CREATED)
        except (OperationalError, DatabaseError) as exc:
            return _db_error_response(exc)


class BundleDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, bundle_id):
        try:
            bundle = get_object_or_404(InputBundle, id=bundle_id)
            data = InputBundleSerializer(bundle).data
            data["judge_runs_count"] = bundle.judge_runs.count()
            data["has_council"] = hasattr(bundle, "council_decision")
            return Response(data)
        except (OperationalError, DatabaseError) as exc:
            return _db_error_response(exc)

    def delete(self, request, bundle_id):
        bundle = get_object_or_404(InputBundle, id=bundle_id)
        bundle.delete()
        AuditLog.objects.create(action="bundle_deleted", target_type="InputBundle", target_id=str(bundle_id))
        return Response(status=status.HTTP_204_NO_CONTENT)


class BundleRunView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, bundle_id):
        bundle = get_object_or_404(InputBundle, id=bundle_id)
        dry_run = bool(request.data.get("dry_run", False))
        run_bundle(bundle, dry_run=dry_run)
        AuditLog.objects.create(
            action="bundle_run",
            target_type="InputBundle",
            target_id=str(bundle.id),
            metadata={"dry_run": dry_run},
        )
        runs = bundle.judge_runs.order_by("-id")
        return Response(JudgeRunSerializer(runs, many=True).data)


class BundleJudgesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, bundle_id):
        bundle = get_object_or_404(InputBundle, id=bundle_id)
        runs = bundle.judge_runs.order_by("id")
        return Response(JudgeRunSerializer(runs, many=True).data)


class BundleCouncilView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, bundle_id):
        bundle = get_object_or_404(InputBundle, id=bundle_id)
        if not hasattr(bundle, "council_decision"):
            return Response({"detail": "council decision not ready"}, status=status.HTTP_404_NOT_FOUND)
        return Response(CouncilDecisionSerializer(bundle.council_decision).data)


class BundleEvidencePackageView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, bundle_id):
        bundle = get_object_or_404(InputBundle, id=bundle_id)
        judge_results = JudgeResult.objects.filter(run__bundle=bundle).select_related("run").prefetch_related("evidence_items")
        outputs = JudgeResultSerializer(judge_results, many=True).data
        evidence = []
        for result in judge_results:
            for item in result.evidence_items.all():
                evidence.append(
                    {
                        "judge_name": result.run.judge_name,
                        "turn_reference": item.turn_reference,
                        "quote": item.quote_text,
                        "why_it_matters": item.why_it_matters,
                    }
                )
        audit_logs = list(
            AuditLog.objects.filter(target_type="InputBundle", target_id=str(bundle.id))
            .order_by("id")
            .values("action", "metadata", "created_at")
        )
        council = CouncilDecisionSerializer(bundle.council_decision).data if hasattr(bundle, "council_decision") else None
        package = {
            "bundle_id": bundle.id,
            "judge_outputs": outputs,
            "evidence": evidence,
            "audit_logs": audit_logs,
            "council": council,
            "traceability": {
                "created_at": bundle.created_at,
                "judge_count": len(outputs),
            },
        }
        return Response(package)


class DashboardStatsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        total_bundles = InputBundle.objects.count()
        total_judge_results = JudgeResult.objects.count()
        by_tier = list(JudgeResult.objects.values("risk_tier").annotate(count=Count("id")).order_by("-count"))
        by_status = list(JudgeResult.objects.values("status").annotate(count=Count("id")).order_by("-count"))
        return Response(
            {
                "total_bundles": total_bundles,
                "total_judge_results": total_judge_results,
                "risk_tier_distribution": by_tier,
                "status_distribution": by_status,
            }
        )


class RegisterView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "user": {"id": user.id, "username": user.username, "email": user.email},
                "tokens": {"refresh": str(refresh), "access": str(refresh.access_token)},
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        username = serializer.validated_data["username"]
        password = serializer.validated_data["password"]
        user = authenticate(username=username, password=password)
        if not user:
            return Response({"detail": "invalid credentials"}, status=status.HTTP_401_UNAUTHORIZED)
        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "user": {"id": user.id, "username": user.username, "email": user.email},
                "tokens": {"refresh": str(refresh), "access": str(refresh.access_token)},
            }
        )


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        return Response({"id": user.id, "username": user.username, "email": user.email})


class ModelRuntimeConfigView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        config = ModelRuntimeConfig.objects.order_by("-updated_at").first()
        if not config:
            config = ModelRuntimeConfig.objects.create(temperature=0.2)
        return Response(ModelRuntimeConfigSerializer(config).data)

    def put(self, request):
        config = ModelRuntimeConfig.objects.order_by("-updated_at").first()
        if not config:
            config = ModelRuntimeConfig.objects.create(temperature=0.2)
        serializer = ModelRuntimeConfigSerializer(config, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        AuditLog.objects.create(
            action="model_runtime_config_updated",
            target_type="ModelRuntimeConfig",
            target_id=str(config.id),
            metadata={"user_id": request.user.id},
        )
        return Response(serializer.data)


class ModelRuntimeConnectivityTestView(APIView):
    permission_classes = [IsAuthenticated]

    def _normalize_base_url(self, value):
        base = (value or "").strip().rstrip("/")
        if not base:
            return ""
        if base.endswith("/chat/completions"):
            return base[: -len("/chat/completions")]
        return base

    def post(self, request):
        payload = request.data if isinstance(request.data, dict) else {}
        provider = payload.get("provider", "openai")
        api_base_url = payload.get("api_base_url", "")
        api_key = payload.get("api_key", "")
        model_name = payload.get("model_name", "gpt-4o-mini")
        if not api_key:
            config = ModelRuntimeConfig.objects.order_by("-updated_at").first()
            if config:
                api_key = config.api_key or ""
                api_base_url = api_base_url or config.api_base_url
                model_name = model_name or config.model_name
        api_base_url = self._normalize_base_url(api_base_url)
        if not api_key:
            return Response({"success": False, "detail": "api key is required"}, status=status.HTTP_400_BAD_REQUEST)
        try:
            client_kwargs = {"api_key": api_key}
            if api_base_url:
                client_kwargs["base_url"] = api_base_url
            client = OpenAI(timeout=20.0, **client_kwargs)
            started = perf_counter()
            response = client.chat.completions.create(
                model=model_name,
                temperature=0,
                max_tokens=12,
                messages=[
                    {"role": "system", "content": "You are a connectivity test assistant."},
                    {"role": "user", "content": "Reply with OK"},
                ],
            )
            latency_ms = int((perf_counter() - started) * 1000)
            text = ""
            if response.choices and response.choices[0].message:
                text = response.choices[0].message.content or ""
            AuditLog.objects.create(
                action="model_runtime_connectivity_tested",
                target_type="ModelRuntimeConfig",
                target_id="runtime",
                metadata={"user_id": request.user.id, "provider": provider, "model_name": model_name, "latency_ms": latency_ms},
            )
            return Response(
                {
                    "success": True,
                    "provider": provider,
                    "model_name": model_name,
                    "latency_ms": latency_ms,
                    "preview": text[:120],
                }
            )
        except Exception as exc:
            return Response({"success": False, "detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
