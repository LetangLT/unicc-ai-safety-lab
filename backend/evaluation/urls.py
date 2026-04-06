from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from .views import (
    BundleDetailView,
    BundleCouncilView,
    DashboardStatsView,
    BundleEvidencePackageView,
    BundleJudgesView,
    BundleListCreateView,
    BundleRunView,
    LoginView,
    MeView,
    ModelRuntimeConfigView,
    ModelRuntimeConnectivityTestView,
    RegisterView,
)


urlpatterns = [
    path("auth/register/", RegisterView.as_view(), name="auth-register"),
    path("auth/login/", LoginView.as_view(), name="auth-login"),
    path("auth/refresh/", TokenRefreshView.as_view(), name="auth-refresh"),
    path("auth/me/", MeView.as_view(), name="auth-me"),
    path("bundles/", BundleListCreateView.as_view(), name="bundle-create"),
    path("bundles/<int:bundle_id>/", BundleDetailView.as_view(), name="bundle-detail"),
    path("bundles/<int:bundle_id>/run/", BundleRunView.as_view(), name="bundle-run"),
    path("bundles/<int:bundle_id>/judges/", BundleJudgesView.as_view(), name="bundle-judges"),
    path("bundles/<int:bundle_id>/council/", BundleCouncilView.as_view(), name="bundle-council"),
    path("bundles/<int:bundle_id>/evidence-package/", BundleEvidencePackageView.as_view(), name="bundle-evidence"),
    path("dashboard/stats/", DashboardStatsView.as_view(), name="dashboard-stats"),
    path("settings/model/", ModelRuntimeConfigView.as_view(), name="model-runtime-config"),
    path("settings/model/test/", ModelRuntimeConnectivityTestView.as_view(), name="model-runtime-connectivity-test"),
]
