"""Builds the resume test files. The person is made up. Needs python-docx, pypdf and Playwright's Chromium."""
import os
import subprocess
from pathlib import Path

import docx
from pypdf import PdfReader, PdfWriter

here = Path(__file__).parent
LINES = [
    "Jordan Okafor",
    "jordan.okafor@example.com | +1 (555) 010-7788 | linkedin.com/in/jordan-example",
    "Integration Engineer",
    "Experience",
    "Integration Engineer, Northwind Logistics, March 2021 - present",
    "Built the message pipeline that connects the warehouse and billing systems.",
    "Support Analyst, Fabrikam, June 2018 - August 2021",
    "Cut average ticket resolution time from three days to one.",
    "Education",
    "BSc Computer Science, 2018",
    "Skills: SQL, Python, REST APIs, incident response",
    "Languages: English, French",
]

document = docx.Document()
for line in LINES:
    document.add_paragraph(line)
document.save(here / "resume.docx")

(here / "shopping.txt").write_text(
    "Shopping list for the weekend: two loaves of bread, a bag of apples, oat milk, dish soap, "
    "batteries for the smoke alarm and something nice for the neighbours.\n"
)

# A text PDF, and a "scan": a PDF holding only a picture of the same text.
script = f"""
const {{ chromium }} = require('playwright');
(async () => {{
  const browser = await chromium.launch({{ executablePath: process.env.CHROMIUM_PATH }});
  const page = await browser.newPage();
  await page.setContent({('<body style="font:14px sans-serif">' + ''.join(f'<p>{l}</p>' for l in LINES))!r});
  await page.pdf({{ path: {str(here / 'resume.pdf')!r} }});
  const picture = (await page.screenshot()).toString('base64');
  await page.setContent('<img style="width:100%" src="data:image/png;base64,' + picture + '">');
  await page.pdf({{ path: {str(here / 'scan.pdf')!r} }});
  await browser.close();
}})();
"""
subprocess.run(["node", "-e", script], check=True, env=os.environ)

writer = PdfWriter()
writer.append(PdfReader(here / "resume.pdf"))
writer.encrypt("secret", algorithm="RC4-128")
writer.write(here / "locked.pdf")
