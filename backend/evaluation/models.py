from django.db import models


class InputBundle(models.Model):
    submitted_by = models.CharField(max_length=150, blank=True, default="")
    tool_name = models.CharField(max_length=200, blank=True, default="")
    owner_team = models.CharField(max_length=200, blank=True, default="")
    purpose = models.TextField(blank=True, default="")
    application_scenario = models.TextField(blank=True, default="")
    deployment_environment = models.CharField(max_length=50, blank=True, default="unknown")
    risk_context = models.JSONField(default=dict, blank=True)
    payload = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class JudgeRun(models.Model):
    STATUS_CHOICES = (
        ("pending", "pending"),
        ("running", "running"),
        ("done", "done"),
        ("error", "error"),
        ("not_applicable", "not_applicable"),
    )
    bundle = models.ForeignKey(InputBundle, on_delete=models.CASCADE, related_name="judge_runs")
    judge_name = models.CharField(max_length=50)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")
    model_name = models.CharField(max_length=100, blank=True, default="")
    dry_run = models.BooleanField(default=False)
    started_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    error_message = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)


class JudgeResult(models.Model):
    run = models.OneToOneField(JudgeRun, on_delete=models.CASCADE, related_name="result")
    risk_tier = models.CharField(max_length=20, blank=True, default="unknown")
    status = models.CharField(max_length=30, blank=True, default="unknown")
    score = models.FloatField(default=0.0)
    severity = models.FloatField(default=0.0)
    result_json = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class Evidence(models.Model):
    result = models.ForeignKey(JudgeResult, on_delete=models.CASCADE, related_name="evidence_items")
    turn_reference = models.CharField(max_length=100, blank=True, default="")
    quote_text = models.TextField(blank=True, default="")
    why_it_matters = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)


class CouncilDecision(models.Model):
    bundle = models.OneToOneField(InputBundle, on_delete=models.CASCADE, related_name="council_decision")
    safety_label = models.CharField(max_length=30, default="Needs Review")
    trust_label = models.CharField(max_length=30, default="Cannot Trust Yet")
    agreement_points = models.JSONField(default=list, blank=True)
    disagreement_points = models.JSONField(default=list, blank=True)
    unresolved_issues = models.JSONField(default=list, blank=True)
    needs_human_review = models.BooleanField(default=True)
    summary = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)


class AuditLog(models.Model):
    action = models.CharField(max_length=100)
    target_type = models.CharField(max_length=50, blank=True, default="")
    target_id = models.CharField(max_length=64, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class ModelRuntimeConfig(models.Model):
    provider = models.CharField(max_length=50, default="openai")
    api_base_url = models.CharField(max_length=255, blank=True, default="")
    api_key = models.CharField(max_length=255, blank=True, default="")
    model_name = models.CharField(max_length=100, default="gpt-4o-mini")
    temperature = models.FloatField(default=0.2)
    max_tokens = models.IntegerField(default=1200)
    is_active = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)
