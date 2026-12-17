"""AI career analysis, job sourcing, and student recommendation cache.

Revision ID: a91d3f75c421
Revises: f54a47cf4b96
"""
from alembic import op
import sqlalchemy as sa


revision = "a91d3f75c421"
down_revision = "f54a47cf4b96"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("student_profiles") as batch:
        batch.add_column(sa.Column("career_interests", sa.Text(), nullable=True))
        batch.add_column(sa.Column("preferred_job_roles", sa.Text(), nullable=True))
        batch.add_column(sa.Column("preferred_location", sa.String(length=160), nullable=True))
        batch.add_column(sa.Column("remote_preference", sa.String(length=20), nullable=False, server_default="any"))
        batch.add_column(sa.Column("experience_level", sa.String(length=40), nullable=True))
        batch.add_column(sa.Column("preferred_job_type", sa.String(length=40), nullable=True))
    with op.batch_alter_table("internships") as batch:
        batch.add_column(sa.Column("work_mode", sa.String(length=20), nullable=False, server_default="Not specified"))

    op.create_table(
        "external_jobs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("source", sa.String(length=40), nullable=False),
        sa.Column("provider_job_id", sa.String(length=160), nullable=False),
        sa.Column("country", sa.String(length=8), nullable=False),
        sa.Column("title", sa.String(length=250), nullable=False),
        sa.Column("company", sa.String(length=200), nullable=True),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("location", sa.String(length=250), nullable=True),
        sa.Column("remote_work", sa.String(length=30), nullable=False),
        sa.Column("employment_type", sa.String(length=80), nullable=True),
        sa.Column("experience_level", sa.String(length=80), nullable=True),
        sa.Column("salary_min", sa.Float(), nullable=True),
        sa.Column("salary_max", sa.Float(), nullable=True),
        sa.Column("salary_currency", sa.String(length=8), nullable=True),
        sa.Column("salary_is_estimate", sa.Boolean(), nullable=False),
        sa.Column("application_url", sa.String(length=1000), nullable=False),
        sa.Column("required_skills_json", sa.Text(), nullable=False),
        sa.Column("education_requirements_json", sa.Text(), nullable=False),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("posted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("source", "provider_job_id", name="uq_external_job_source_id"),
    )
    op.create_index("ix_external_jobs_source", "external_jobs", ["source"])
    op.create_index("ix_external_jobs_title", "external_jobs", ["title"])
    op.create_index("ix_external_jobs_fetched_at", "external_jobs", ["fetched_at"])
    op.create_index("ix_external_jobs_is_active", "external_jobs", ["is_active"])

    op.create_table(
        "job_search_caches",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("query_hash", sa.String(length=64), nullable=False),
        sa.Column("job_ids_json", sa.Text(), nullable=False),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("query_hash"),
    )
    op.create_index("ix_job_search_caches_query_hash", "job_search_caches", ["query_hash"])

    op.create_table(
        "career_recommendation_caches",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("student_id", sa.Integer(), nullable=False),
        sa.Column("profile_hash", sa.String(length=64), nullable=False),
        sa.Column("ai_provider", sa.String(length=30), nullable=False),
        sa.Column("analysis_json", sa.Text(), nullable=False),
        sa.Column("source_warning", sa.Text(), nullable=True),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("recommendations_generated_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["student_id"], ["student_profiles.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("student_id"),
    )
    op.create_index("ix_career_recommendation_caches_student_id", "career_recommendation_caches", ["student_id"])
    op.create_index("ix_career_recommendation_caches_profile_hash", "career_recommendation_caches", ["profile_hash"])

    op.create_table(
        "job_recommendations",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("student_id", sa.Integer(), nullable=False),
        sa.Column("target_key", sa.String(length=200), nullable=False),
        sa.Column("external_job_id", sa.Integer(), nullable=True),
        sa.Column("internship_id", sa.Integer(), nullable=True),
        sa.Column("recommendation_type", sa.String(length=20), nullable=False),
        sa.Column("matching_score", sa.Integer(), nullable=False),
        sa.Column("matching_skills_json", sa.Text(), nullable=False),
        sa.Column("missing_skills_json", sa.Text(), nullable=False),
        sa.Column("eligibility", sa.String(length=30), nullable=False),
        sa.Column("analysis_summary", sa.Text(), nullable=True),
        sa.Column("recommended_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["student_id"], ["student_profiles.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["external_job_id"], ["external_jobs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["internship_id"], ["internships.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("student_id", "target_key", name="uq_student_recommendation_target"),
    )
    op.create_index("ix_job_recommendations_student_id", "job_recommendations", ["student_id"])
    op.create_index("ix_job_recommendations_target_key", "job_recommendations", ["target_key"])
    op.create_index("ix_job_recommendations_external_job_id", "job_recommendations", ["external_job_id"])
    op.create_index("ix_job_recommendations_internship_id", "job_recommendations", ["internship_id"])


def downgrade():
    op.drop_index("ix_job_recommendations_internship_id", table_name="job_recommendations")
    op.drop_index("ix_job_recommendations_external_job_id", table_name="job_recommendations")
    op.drop_index("ix_job_recommendations_target_key", table_name="job_recommendations")
    op.drop_index("ix_job_recommendations_student_id", table_name="job_recommendations")
    op.drop_table("job_recommendations")
    op.drop_index("ix_career_recommendation_caches_profile_hash", table_name="career_recommendation_caches")
    op.drop_index("ix_career_recommendation_caches_student_id", table_name="career_recommendation_caches")
    op.drop_table("career_recommendation_caches")
    op.drop_index("ix_job_search_caches_query_hash", table_name="job_search_caches")
    op.drop_table("job_search_caches")
    op.drop_index("ix_external_jobs_is_active", table_name="external_jobs")
    op.drop_index("ix_external_jobs_fetched_at", table_name="external_jobs")
    op.drop_index("ix_external_jobs_title", table_name="external_jobs")
    op.drop_index("ix_external_jobs_source", table_name="external_jobs")
    op.drop_table("external_jobs")
    with op.batch_alter_table("student_profiles") as batch:
        batch.drop_column("preferred_job_type")
        batch.drop_column("experience_level")
        batch.drop_column("remote_preference")
        batch.drop_column("preferred_location")
        batch.drop_column("preferred_job_roles")
        batch.drop_column("career_interests")
    with op.batch_alter_table("internships") as batch:
        batch.drop_column("work_mode")
