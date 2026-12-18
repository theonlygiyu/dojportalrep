"""Seeds a few labeled sample cases (only if the archive is empty). Run: python seed.py"""

import asyncio

from lib.db import db, ensure_indexes
from models.case import Case, Ruling

SAMPLES = [
    Case(
        case_number="SA-2026-0001",
        title="State of San Andreas v. Marcus Vance (Sample)",
        defendant="Marcus Vance",
        charges=["Armed Robbery", "Evading a Peace Officer"],
        filing_date="2026-01-12",
        status="Closed",
        presiding_judge="Hon. Eleanor Brooks",
        description="Sample case. Defendant allegedly robbed the Fleeca Bank on Route 68 and fled from LSPD units. Edit or delete this sample at any time.",
        ruling=Ruling(
            verdict="Guilty",
            sentence="48 months, $25,000 fine",
            ruling_date="2026-01-20",
            notes="Dashcam and bank CCTV evidence were conclusive.",
            recorded_by="Hon. Eleanor Brooks",
        ),
        created_by="Sample data",
    ),
    Case(
        case_number="SA-2026-0002",
        title="State of San Andreas v. Jackson Reed (Sample)",
        defendant="Jackson Reed",
        charges=["Grand Theft Auto", "Possession of an Unlicensed Firearm"],
        filing_date="2026-02-03",
        status="Open",
        presiding_judge="Hon. Eleanor Brooks",
        description="Sample case. Vehicle reported stolen in Sandy Shores; firearm recovered during traffic stop.",
        created_by="Sample data",
    ),
    Case(
        case_number="SA-2026-0003",
        title="State of San Andreas v. Dana Ortiz (Sample)",
        defendant="Dana Ortiz",
        charges=["Reckless Driving"],
        filing_date="2026-02-10",
        status="Closed",
        presiding_judge="Hon. Victor Hale",
        description="Sample case. Charge contested due to missing body-cam footage.",
        ruling=Ruling(
            verdict="Dismissed",
            sentence="No penalty",
            ruling_date="2026-02-14",
            notes="Insufficient evidence presented by the prosecution.",
            recorded_by="Hon. Victor Hale",
        ),
        created_by="Sample data",
    ),
]


async def main() -> None:
    await ensure_indexes()
    if await db.cases.count_documents({}) == 0:
        await db.cases.insert_many([c.model_dump() for c in SAMPLES])
        print(f"Seeded {len(SAMPLES)} sample cases")
    else:
        print("Cases already exist; skipping")


if __name__ == "__main__":
    asyncio.run(main())
