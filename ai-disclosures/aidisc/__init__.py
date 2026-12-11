"""Data/AI mentions in listed-company disclosures."""
from pathlib import Path

CONFIG_DIR = Path(__file__).parent / "config"
SOURCE_TYPES = ("annual_report", "annual_shareholders_document", "earnings_report",
                "earnings_webcast", "relevant_fact")
