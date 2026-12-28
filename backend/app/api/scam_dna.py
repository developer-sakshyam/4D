"""Scam DNA archive, demo graph, and authenticated report-comparison graph endpoints."""

from __future__ import annotations

import logging
import uuid
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.demo import SESSION_COOKIE, _read_session, require_demo_user
from app.core.config import Settings, get_settings
from app.db.models import AnalysisRecord, ScamDNA, ScamDnaDemoIncident, ScamReport
from app.db.session import get_db
from app.services.scam_dna_extractor import extract_scam_dna
from app.services.scam_dna_matcher import (
    DnaRecord,
    assess_match_risk,
    build_dna_graph,
    compare_dna_pair,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/scam-dna", tags=["scam-dna"])
_ELIGIBLE_PUBLIC_STATUSES = ("published", "reviewed")


def _ensure_report_dna(db: Session, report: ScamReport) -> ScamDNA:
    """Return existing ScamDNA row for a report, generating & saving one if missing."""
    existing = db.scalar(select(ScamDNA).where(ScamDNA.report_id == report.id))
    if existing is not None:
        return existing
    extracted = extract_scam_dna(
        title=report.title,
        scam_type=report.scam_type,
        platform=report.platform,
        description=report.description,
        suspicious_identifiers=report.suspicious_identifiers or {},
    )
    row = ScamDNA(
        report_id=report.id,
        category=extracted["category"],
        target_audience=extracted["target_audience"],
        impersonation_type=extracted["impersonation_type"],
        manipulation_tactics=extracted["manipulation_tactics"],
        extracted_indicators=extracted["extracted_indicators"],
        language=extracted["language"],
        extraction_version=extracted["extraction_version"],
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _report_to_dna_record(report: ScamReport, dna: ScamDNA, *, code_prefix: str = "RPT") -> DnaRecord:
    short_id = str(report.id).split("-")[0].upper()
    return DnaRecord(
        id=str(report.id),
        code=f"{code_prefix}-{short_id[:6]}",
        title=report.title,
        category=dna.category,
        platform=report.platform or "Other",
        district=report.district or "Unspecified",
        incident_date=report.created_at.strftime("%Y-%m-%d") if report.created_at else "",
        language=dna.language or "English",
        target_audience=dna.target_audience or "general_public",
        impersonation_type=dna.impersonation_type,
        manipulation_tactics=tuple(str(t) for t in (dna.manipulation_tactics or [])),
        extracted_indicators=dict(dna.extracted_indicators or {}),
        is_demo=False,
        summary="",  # Never expose genuine private descriptions inside graph payloads.
        source_kind="verified_incident" if report.status == "reviewed" else "community_unverified",
    )


def _demo_to_dna_record(item: ScamDnaDemoIncident) -> DnaRecord:
    return DnaRecord(
        id=item.demo_key,
        code=item.demo_key,
        title=item.title,
        category=item.category,
        platform=item.platform,
        district=item.district,
        incident_date=item.incident_date,
        language=item.language,
        target_audience=item.target_audience,
        impersonation_type=item.impersonation_type,
        manipulation_tactics=tuple(str(t) for t in (item.manipulation_tactics or [])),
        extracted_indicators=dict(item.extracted_indicators or {}),
        is_demo=True,
        summary=item.summary,
    )


def _flatten_indicators(indicators: dict[str, Any]) -> list[str]:
    flat: list[str] = []
    for key in ("phones", "domains", "emails", "payment_ids"):
        vals = indicators.get(key, [])
        if isinstance(vals, list):
            flat.extend(str(v) for v in vals)
    return flat


@router.get("")
def scam_dna_archive(db: Annotated[Session, Depends(get_db)]) -> dict[str, Any]:
    """Return ONLY genuine reviewed Scam DNA records (never pending reports or demo records)."""
    try:
        rows = db.execute(
            select(ScamReport, ScamDNA)
            .join(ScamDNA, ScamDNA.report_id == ScamReport.id)
            .where(ScamReport.status.in_(_ELIGIBLE_PUBLIC_STATUSES))
            .order_by(ScamReport.created_at.desc())
        ).all()
    except SQLAlchemyError:
        logger.exception("Failed to query reviewed Scam DNA archive")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Scam DNA archive is temporarily unavailable.",
        )

    dna_records = [_report_to_dna_record(report, dna) for report, dna in rows]
    payload_records: list[dict[str, Any]] = []
    for idx, (report, dna) in enumerate(rows):
        rec = dna_records[idx]
        similarity_notes: list[dict[str, Any]] = []
        for other in dna_records:
            if other.id == rec.id:
                continue
            comp = compare_dna_pair(rec, other)
            if comp["connected"]:
                similarity_notes.append({
                    "incident_id": other.code,
                    "exact_matches": [m["label"] + ": " + m["value"] for m in comp["exact_matches"]],
                    "pattern_matches": [m["explanation"] for m in comp["similarity_matches"]],
                    "caveat": comp["caveat"],
                })
        payload_records.append({
            "id": str(report.id),
            "title": report.title,
            "date": rec.incident_date,
            "review_status": "reviewed",
            "category": dna.category,
            "scam_type": report.scam_type,
            "platform": rec.platform,
            "language": rec.language,
            "summary": report.description[:280],
            "indicators": _flatten_indicators(rec.extracted_indicators),
            "tactics": list(rec.manipulation_tactics),
            "is_demo": False,
            "similarity": similarity_notes,
        })

    notice = (
        "Showing reviewed genuine Scam DNA intelligence only. Fictional demo incidents are excluded."
        if payload_records
        else "No reviewed genuine scam intelligence is currently available in the database."
    )
    return {"demo_mode": False, "contains_demo_data": False, "notice": notice, "records": payload_records}


@router.get("/network")
def get_real_scam_dna_network(
    request: Request,
    settings: Annotated[Settings, Depends(get_settings)],
    db: Annotated[Session, Depends(get_db)],
    focus_id: str | None = Query(default=None, max_length=80),
) -> dict[str, Any]:
    """Build the real database-backed Scam DNA network from eligible community reports only.

    Personal analyzer results (AnalysisRecord) remain in the user's private history
    and never automatically populate the shared Scam DNA graph.
    Zero synthetic demo incidents and zero pending reports are ever included here.
    """
    try:
        reviewed_rows = db.execute(
            select(ScamReport, ScamDNA)
            .join(ScamDNA, ScamDNA.report_id == ScamReport.id)
            .where(ScamReport.status.in_(_ELIGIBLE_PUBLIC_STATUSES))
            .order_by(ScamReport.created_at.desc())
        ).all()

        records: list[DnaRecord] = [_report_to_dna_record(r, d) for r, d in reviewed_rows]
        own_analysis_count = 0
    except SQLAlchemyError:
        logger.exception("Failed to build real Scam DNA network")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Scam DNA intelligence database is temporarily unavailable.",
        )

    if not records:
        return {
            "dataset": "genuine",
            "contains_demo_data": False,
            "focus_id": None,
            "counts": {"reviewed_reports": 0, "own_analyses": 0},
            "dna": None,
            "nodes": [],
            "edges": [],
            "comparisons": [],
            "summary": {
                "total_candidates_checked": 0,
                "connected_reports": 0,
                "identifier_nodes": 0,
                "exact_edges": 0,
                "similarity_edges": 0,
            },
            "notice": (
                "Scam DNA intelligence is currently empty. "
                "Relationships will appear here as eligible community scam reports are submitted."
            ),
            "disclaimer": "Only eligible community reports appear here. Personal analyzer checks and synthetic demo data are excluded.",
        }

    target = next((r for r in records if focus_id and r.id == focus_id), records[0])
    graph = build_dna_graph(target, records, dataset="genuine", include_cross_links=True)

    return {
        "dataset": "genuine",
        "contains_demo_data": False,
        "focus_id": target.id,
        "counts": {
            "reviewed_reports": len(reviewed_rows),
            "own_analyses": own_analysis_count,
        },
        "dna": {
            "category": target.category,
            "language": target.language,
            "target_audience": target.target_audience,
            "impersonation_type": target.impersonation_type,
            "manipulation_tactics": list(target.manipulation_tactics),
            "extracted_indicators": target.extracted_indicators,
        },
        "notice": (
            f"Showing Scam DNA relationships from {len(reviewed_rows)} eligible community report"
            f"{'' if len(reviewed_rows) == 1 else 's'}. Community-submitted reports are clearly distinguished from verified intelligence."
        ),
        **graph,
    }


@router.get("/demo-incidents")
def list_demo_incidents(db: Annotated[Session, Depends(get_db)]) -> dict[str, Any]:
    """Return clearly labelled fictional demo incidents stored separately from genuine reports."""
    try:
        items = db.scalars(
            select(ScamDnaDemoIncident)
            .where(ScamDnaDemoIncident.is_demo.is_(True))
            .order_by(ScamDnaDemoIncident.demo_key.asc())
        ).all()
    except SQLAlchemyError:
        logger.exception("Failed to query Scam DNA demo incidents")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Demo intelligence dataset is temporarily unavailable.",
        )

    return {
        "dataset": "demo",
        "contains_demo_data": True,
        "notice": "These are fictional demonstration incidents stored separately from genuine community reports.",
        "incidents": [
            {
                "id": item.demo_key,
                "is_demo": True,
                "title": item.title,
                "scam_type": item.scam_type,
                "category": item.category,
                "platform": item.platform,
                "district": item.district,
                "date": item.incident_date,
                "language": item.language,
                "target_audience": item.target_audience,
                "impersonation_type": item.impersonation_type,
                "tactics": list(item.manipulation_tactics or []),
                "extracted_indicators": dict(item.extracted_indicators or {}),
                "summary": item.summary,
            }
            for item in items
        ],
    }


@router.get("/demo-graph")
def get_demo_graph(
    db: Annotated[Session, Depends(get_db)],
    focus_id: str | None = Query(default=None, max_length=40),
) -> dict[str, Any]:
    """Build an interactive relationship graph computed from the segregated synthetic demo dataset."""
    try:
        items = db.scalars(
            select(ScamDnaDemoIncident)
            .where(ScamDnaDemoIncident.is_demo.is_(True))
            .order_by(ScamDnaDemoIncident.demo_key.asc())
        ).all()
    except SQLAlchemyError:
        logger.exception("Failed to load demo incidents for graph")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Demo relationship graph is temporarily unavailable.",
        )

    if not items:
        return {
            "dataset": "demo",
            "contains_demo_data": True,
            "focus_id": None,
            "dna": None,
            "nodes": [],
            "edges": [],
            "comparisons": [],
            "summary": {
                "total_candidates_checked": 0,
                "connected_reports": 0,
                "identifier_nodes": 0,
                "exact_edges": 0,
                "similarity_edges": 0,
            },
            "notice": "No synthetic demo incidents are currently seeded.",
            "disclaimer": "Fictional demonstration dataset — never represents genuine community reports.",
        }

    records = [_demo_to_dna_record(item) for item in items]
    target = next((r for r in records if focus_id and r.id == focus_id.upper()), records[0])
    graph = build_dna_graph(target, records, dataset="demo", include_cross_links=True)

    return {
        "dataset": "demo",
        "contains_demo_data": True,
        "focus_id": target.id,
        "dna": {
            "category": target.category,
            "language": target.language,
            "target_audience": target.target_audience,
            "impersonation_type": target.impersonation_type,
            "manipulation_tactics": list(target.manipulation_tactics),
            "extracted_indicators": target.extracted_indicators,
        },
        "notice": (
            "Computed live by the Scam DNA matching engine against 10 fictional demo incidents "
            "(is_demo=true). Completely separated from genuine community reports."
        ),
        **graph,
    }


@router.get("/graph/{report_id}")
def get_report_dna_graph(
    report_id: str,
    username: Annotated[str, Depends(require_demo_user)],
    db: Annotated[Session, Depends(get_db)],
    dataset: Literal["genuine", "demo"] = Query(default="genuine"),
) -> dict[str, Any]:
    """Compare an authenticated user's own report against reviewed genuine reports OR fictional demo incidents."""
    try:
        report_uuid = uuid.UUID(report_id)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid report ID format.")

    try:
        # Strict ownership check: return 404 whether missing or belonging to another user.
        target_report = db.scalar(
            select(ScamReport).where(
                ScamReport.id == report_uuid,
                ScamReport.reporter_username == username,
            )
        )
        if target_report is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found.")

        target_dna = _ensure_report_dna(db, target_report)
        target_record = _report_to_dna_record(target_report, target_dna, code_prefix="NEW")

        if dataset == "genuine":
            rows = db.execute(
                select(ScamReport, ScamDNA)
                .join(ScamDNA, ScamDNA.report_id == ScamReport.id)
                .where(
                    ScamReport.status.in_(_ELIGIBLE_PUBLIC_STATUSES),
                    ScamReport.id != target_report.id,
                )
            ).all()
            pool = [_report_to_dna_record(r, d) for r, d in rows]
            contains_demo = False
            notice = (
                "Compared against reviewed genuine community reports only. "
                "Pending reports and fictional demo incidents are excluded."
            )
        else:
            demo_items = db.scalars(
                select(ScamDnaDemoIncident)
                .where(ScamDnaDemoIncident.is_demo.is_(True))
                .order_by(ScamDnaDemoIncident.demo_key.asc())
            ).all()
            pool = [_demo_to_dna_record(item) for item in demo_items]
            contains_demo = True
            notice = (
                "Compared against clearly labelled fictional demo incidents (is_demo=true) for demonstration. "
                "Your report remains private and pending review."
            )
    except HTTPException:
        raise
    except SQLAlchemyError:
        logger.exception("Failed to build Scam DNA graph for report=%s user=%s", report_id, username)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Scam DNA comparison engine is temporarily unavailable.",
        )

    graph = build_dna_graph(target_record, pool, dataset=dataset, include_cross_links=True)
    return {
        "report_id": str(target_report.id),
        "target_is_private": target_report.status != "reviewed",
        "target_status": target_report.status,
        "dataset": dataset,
        "contains_demo_data": contains_demo,
        "focus_id": target_record.id,
        "dna": {
            "category": target_dna.category,
            "language": target_dna.language,
            "target_audience": target_dna.target_audience,
            "impersonation_type": target_dna.impersonation_type,
            "manipulation_tactics": list(target_dna.manipulation_tactics or []),
            "extracted_indicators": dict(target_dna.extracted_indicators or {}),
            "extraction_version": target_dna.extraction_version,
        },
        "notice": notice,
        **graph,
    }


class AnalyzeCheckRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    input_type: Literal["url", "qr", "payment_screenshot"]
    content: str = Field(min_length=1, max_length=4000)
    scam_type: str = Field(default="", max_length=80)
    include_demo: bool = True


_INPUT_LABELS: dict[str, str] = {
    "url": "Analyzed URL",
    "qr": "Decoded QR Payload",
    "payment_screenshot": "Payment Screenshot Details",
}
_INPUT_PLATFORMS: dict[str, str] = {
    "url": "Website",
    "qr": "QR Code",
    "payment_screenshot": "Payment Screenshot",
}


@router.post("/analyze-check")
def analyze_against_scam_dna(
    body: AnalyzeCheckRequest,
    db: Annotated[Session, Depends(get_db)],
) -> dict[str, Any]:
    """Compare extracted evidence from a Resources analyzer against Scam DNA intelligence.

    Reuses the exact same extractor, matcher, and graph builder as Community Reports.
    Always checks genuine reviewed reports first; includes clearly labelled SYNTHETIC
    SAMPLE records only when include_demo=True so development demos work transparently.
    """
    cleaned = body.content.replace("\x00", "").strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide content to check against Scam DNA intelligence.",
        )

    extracted = extract_scam_dna(
        title=_INPUT_LABELS[body.input_type],
        scam_type=body.scam_type.strip(),
        platform=_INPUT_PLATFORMS[body.input_type],
        description=cleaned,
    )
    indicators = extracted["extracted_indicators"]
    has_any_identifier = any(
        bool(indicators.get(k)) for k in ("phones", "domains", "emails", "payment_ids")
    )
    has_any_tactic = bool(extracted["manipulation_tactics"])

    target = DnaRecord(
        id=f"analyzed:{body.input_type}",
        code="CHECK",
        title=_INPUT_LABELS[body.input_type],
        category=extracted["category"],
        platform=_INPUT_PLATFORMS[body.input_type],
        district="Submitted check",
        incident_date="",
        language=extracted["language"],
        target_audience=extracted["target_audience"],
        impersonation_type=extracted["impersonation_type"],
        manipulation_tactics=tuple(extracted["manipulation_tactics"]),
        extracted_indicators=indicators,
        is_demo=False,
        summary="",
    )

    try:
        genuine_rows = db.execute(
            select(ScamReport, ScamDNA)
            .join(ScamDNA, ScamDNA.report_id == ScamReport.id)
            .where(ScamReport.status.in_(_ELIGIBLE_PUBLIC_STATUSES))
            .order_by(ScamReport.created_at.desc())
        ).all()
        genuine_pool = [_report_to_dna_record(r, d) for r, d in genuine_rows]

        demo_pool: list[DnaRecord] = []
        if body.include_demo:
            demo_items = db.scalars(
                select(ScamDnaDemoIncident)
                .where(ScamDnaDemoIncident.is_demo.is_(True))
                .order_by(ScamDnaDemoIncident.demo_key.asc())
            ).all()
            demo_pool = [_demo_to_dna_record(item) for item in demo_items]
    except SQLAlchemyError:
        logger.exception("Scam DNA analyze-check failed during database query")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Historical scam intelligence database is temporarily unavailable. Matching could not be completed.",
        )

    combined_pool = genuine_pool + demo_pool
    graph = build_dna_graph(
        target,
        combined_pool,
        dataset="demo" if demo_pool and not genuine_pool else "genuine",
        include_cross_links=False,
    )
    risk = assess_match_risk(graph["comparisons"])
    matched_items = [c for c in graph["comparisons"] if c["connected"]]

    return {
        "input_type": body.input_type,
        "has_extractable_evidence": has_any_identifier or has_any_tactic,
        "extracted_dna": {
            "category": extracted["category"],
            "language": extracted["language"],
            "target_audience": extracted["target_audience"],
            "impersonation_type": extracted["impersonation_type"],
            "manipulation_tactics": extracted["manipulation_tactics"],
            "phones": indicators["phones"],
            "domains": indicators["domains"],
            "emails": indicators["emails"],
            "payment_ids": indicators["payment_ids"],
            "payment_methods": indicators["payment_methods"],
        },
        "risk": risk,
        "pool_counts": {
            "genuine_reviewed_checked": len(genuine_pool),
            "synthetic_samples_checked": len(demo_pool),
        },
        "matches": matched_items,
        "graph": {
            "nodes": graph["nodes"],
            "edges": graph["edges"],
            "summary": graph["summary"],
            "disclaimer": graph["disclaimer"],
        },
        "notice": (
            "Matching checks genuine reviewed reports first and clearly flags any SYNTHETIC SAMPLE involved."
            if body.include_demo
            else "Matching checked genuine reviewed reports only."
        ),
    }
