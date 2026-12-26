"""Unit tests for CarePrep AI Service security helpers and JSON normalization."""

import unittest
from app.security import scrub_pii, matches_magic_bytes
from app.gemini_client import _parse_json_strict, GeminiError
from app.routes.v2_routes import _normalize_extracted_payload


class TestSecurityAndParsing(unittest.TestCase):
    def test_scrub_pii_redacts_identifiers_but_keeps_dosages(self):
        text = (
            "Patient Name: Ramesh Kumar\n"
            "Phone: +91 9876543210\n"
            "Email: ramesh@example.com\n"
            "Aadhaar: 1234 5678 9012\n"
            "Rx: Dolo 650 mg, 1-0-1 for 5 days, Year 2025"
        )
        cleaned = scrub_pii(text)
        self.assertNotIn("Ramesh Kumar", cleaned)
        self.assertNotIn("9876543210", cleaned)
        self.assertNotIn("ramesh@example.com", cleaned)
        self.assertNotIn("1234 5678 9012", cleaned)
        self.assertIn("650 mg", cleaned)
        self.assertIn("2025", cleaned)

    def test_magic_bytes_validation(self):
        self.assertTrue(matches_magic_bytes(b"%PDF-1.5 rest of file", "application/pdf"))
        self.assertTrue(matches_magic_bytes(b"\xff\xd8\xff\xe0\x00\x10JF", "image/jpeg"))
        self.assertTrue(matches_magic_bytes(b"\x89PNG\r\n\x1a\n\x00", "image/png"))
        self.assertFalse(matches_magic_bytes(b"hello world!!", "application/pdf"))
        self.assertFalse(matches_magic_bytes(b"hello world!!", "image/jpeg"))

    def test_parse_json_strict_strips_fences_and_rejects_bad_input(self):
        fenced = '```json\n{"docKind": "prescription", "isReadable": true}\n```'
        self.assertEqual(_parse_json_strict(fenced)["docKind"], "prescription")
        with self.assertRaises(GeminiError):
            _parse_json_strict("not json at all")
        with self.assertRaises(GeminiError):
            _parse_json_strict("[1, 2, 3]")

    def test_normalize_extracted_payload_handles_missing_fields(self):
        out = _normalize_extracted_payload(
            {
                "docKind": "invalid_kind",
                "medications": [
                    {
                        "brandName": "Dolo-650",
                        "genericIngredients": ["Acetaminophen"],
                        "schedule": {"morning": True, "evening": "yes"},
                        "confidence": "unsure",
                    },
                    {"brandName": ""},  # skipped
                ],
            },
            "hi",
        )
        self.assertEqual(out["docKind"], "other")
        self.assertEqual(out["patientLocalized"]["lang"], "hi")
        self.assertEqual(len(out["medications"]), 1)
        self.assertEqual(out["medications"][0]["genericIngredients"], ["acetaminophen"])
        self.assertEqual(out["medications"][0]["confidence"], "low")


if __name__ == "__main__":
    unittest.main()
