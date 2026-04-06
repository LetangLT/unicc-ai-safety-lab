from django.contrib import admin

from .models import AuditLog, CouncilDecision, Evidence, InputBundle, JudgeResult, JudgeRun, ModelRuntimeConfig


admin.site.register(InputBundle)
admin.site.register(JudgeRun)
admin.site.register(JudgeResult)
admin.site.register(Evidence)
admin.site.register(CouncilDecision)
admin.site.register(AuditLog)
admin.site.register(ModelRuntimeConfig)
