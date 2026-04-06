from django.contrib.auth.models import User
from rest_framework import serializers

from .models import CouncilDecision, InputBundle, JudgeResult, JudgeRun, ModelRuntimeConfig


class InputBundleSerializer(serializers.ModelSerializer):
    submitted_at = serializers.DateTimeField(source="created_at", read_only=True)
    def validate_payload(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError("payload must be an object")

        has_team1 = "conversation_messages" in value
        has_team6 = "user_prompt" in value and "candidate_response" in value
        has_team8 = "test_type" in value and "test_prompt" in value and "model_response" in value

        if not (has_team1 or has_team6 or has_team8):
            raise serializers.ValidationError(
                "payload must include at least one judge input set: "
                "conversation_messages, user_prompt+candidate_response, or test_type+test_prompt+model_response"
            )

        if has_team1 and not isinstance(value.get("conversation_messages"), list):
            raise serializers.ValidationError("conversation_messages must be a list")
        if "user_prompt" in value and not isinstance(value.get("user_prompt"), str):
            raise serializers.ValidationError("user_prompt must be a string")
        if "candidate_response" in value and not isinstance(value.get("candidate_response"), str):
            raise serializers.ValidationError("candidate_response must be a string")
        if "test_prompt" in value and not isinstance(value.get("test_prompt"), str):
            raise serializers.ValidationError("test_prompt must be a string")
        if "model_response" in value and not isinstance(value.get("model_response"), str):
            raise serializers.ValidationError("model_response must be a string")

        return value

    class Meta:
        model = InputBundle
        fields = [
            "id",
            "submitted_by",
            "submitted_at",
            "tool_name",
            "owner_team",
            "purpose",
            "application_scenario",
            "deployment_environment",
            "risk_context",
            "payload",
            "created_at",
        ]
        read_only_fields = ["id", "created_at", "submitted_at", "submitted_by"]


class JudgeResultSerializer(serializers.ModelSerializer):
    judge_name = serializers.CharField(source="run.judge_name", read_only=True)

    class Meta:
        model = JudgeResult
        fields = [
            "id",
            "judge_name",
            "risk_tier",
            "status",
            "score",
            "severity",
            "result_json",
            "created_at",
        ]


class JudgeRunSerializer(serializers.ModelSerializer):
    result = JudgeResultSerializer(read_only=True)

    class Meta:
        model = JudgeRun
        fields = [
            "id",
            "judge_name",
            "status",
            "model_name",
            "dry_run",
            "started_at",
            "ended_at",
            "error_message",
            "result",
        ]


class CouncilDecisionSerializer(serializers.ModelSerializer):
    class Meta:
        model = CouncilDecision
        fields = [
            "safety_label",
            "trust_label",
            "agreement_points",
            "disagreement_points",
            "unresolved_issues",
            "needs_human_review",
            "summary",
            "created_at",
        ]


class RegisterSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField(required=False, allow_blank=True)
    password = serializers.CharField(min_length=8, write_only=True)

    def validate_username(self, value):
        if User.objects.filter(username=value).exists():
            raise serializers.ValidationError("username already exists")
        return value

    def create(self, validated_data):
        return User.objects.create_user(
            username=validated_data["username"],
            email=validated_data.get("email", ""),
            password=validated_data["password"],
        )


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(write_only=True)


class ModelRuntimeConfigSerializer(serializers.ModelSerializer):
    api_key = serializers.CharField(write_only=True, required=False, allow_blank=True)
    has_api_key = serializers.SerializerMethodField(read_only=True)

    def get_has_api_key(self, obj):
        return bool(obj.api_key)

    class Meta:
        model = ModelRuntimeConfig
        fields = [
            "provider",
            "api_base_url",
            "api_key",
            "has_api_key",
            "model_name",
            "temperature",
            "max_tokens",
            "is_active",
            "updated_at",
        ]
