import argparse
import json
import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree

from pypdf import PdfReader


SUPPORTED_EXTENSIONS = {'.pptx', '.pdf'}
WHITESPACE_PATTERN = re.compile(r'\s+')
SLIDE_PATH_PATTERN = re.compile(r'ppt/slides/slide(\d+)\.xml$')


def normalize_text(value: str) -> str:
    return WHITESPACE_PATTERN.sub(' ', value).strip()


def extract_xml_text(xml_bytes: bytes) -> str:
    root = ElementTree.fromstring(xml_bytes)
    text_parts = []

    for element in root.iter():
        if element.tag.endswith('}t') and element.text:
            text_parts.append(element.text)

    return normalize_text(' '.join(text_parts))


def extract_pptx_entries(file_path: Path) -> list[dict]:
    entries = []

    with zipfile.ZipFile(file_path) as archive:
        slide_names = [
            name
            for name in archive.namelist()
            if SLIDE_PATH_PATTERN.match(name)
        ]

        for slide_name in sorted(slide_names, key=lambda name: int(SLIDE_PATH_PATTERN.match(name).group(1))):
            slide_number = int(SLIDE_PATH_PATTERN.match(slide_name).group(1))
            text = extract_xml_text(archive.read(slide_name))
            if text:
                entries.append({
                    'sourceType': 'pptx',
                    'sourcePath': str(file_path),
                    'documentName': file_path.name,
                    'unitType': 'slide',
                    'unitNumber': slide_number,
                    'text': text,
                })

    return entries


def extract_pdf_entries(file_path: Path) -> list[dict]:
    entries = []
    reader = PdfReader(str(file_path))

    for page_index, page in enumerate(reader.pages, start=1):
        text = normalize_text(page.extract_text() or '')
        if text:
            entries.append({
                'sourceType': 'pdf',
                'sourcePath': str(file_path),
                'documentName': file_path.name,
                'unitType': 'page',
                'unitNumber': page_index,
                'text': text,
            })

    return entries


def write_text_mirror(output_directory: Path, entries_by_document: dict[str, list[dict]]) -> None:
    text_directory = output_directory / 'text'
    text_directory.mkdir(parents=True, exist_ok=True)

    for document_name, entries in entries_by_document.items():
        safe_name = re.sub(r'[^\w\u4e00-\u9fff.-]+', '_', document_name)
        text_path = text_directory / f'{safe_name}.txt'
        chunks = []
        for entry in entries:
            chunks.append(f"[{entry['documentName']} {entry['unitType']} {entry['unitNumber']}]\n{entry['text']}\n")
        text_path.write_text('\n'.join(chunks), encoding='utf-8')


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--courseware-dir', default='课件')
    parser.add_argument('--output-dir', default='tmp/courseware-index')
    args = parser.parse_args()

    courseware_directory = Path(args.courseware_dir).resolve()
    output_directory = Path(args.output_dir).resolve()
    output_directory.mkdir(parents=True, exist_ok=True)

    entries = []
    for file_path in sorted(courseware_directory.rglob('*')):
        if not file_path.is_file() or file_path.suffix.lower() not in SUPPORTED_EXTENSIONS:
            continue

        if file_path.suffix.lower() == '.pptx':
            entries.extend(extract_pptx_entries(file_path))
        elif file_path.suffix.lower() == '.pdf':
            entries.extend(extract_pdf_entries(file_path))

    index_path = output_directory / 'courseware-index.jsonl'
    with index_path.open('w', encoding='utf-8') as output_file:
        for entry in entries:
            output_file.write(json.dumps(entry, ensure_ascii=False) + '\n')

    entries_by_document = {}
    for entry in entries:
        entries_by_document.setdefault(entry['documentName'], []).append(entry)
    write_text_mirror(output_directory, entries_by_document)

    summary = {
        'coursewareDirectory': str(courseware_directory),
        'outputDirectory': str(output_directory),
        'documentCount': len(entries_by_document),
        'entryCount': len(entries),
        'documents': [
            {
                'documentName': document_name,
                'entryCount': len(document_entries),
                'sourceType': document_entries[0]['sourceType'],
            }
            for document_name, document_entries in sorted(entries_by_document.items())
        ],
    }
    (output_directory / 'courseware-index-summary.json').write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + '\n',
        encoding='utf-8',
    )

    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
