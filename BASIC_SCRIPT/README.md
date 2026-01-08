# Menu Data Fetcher Script

This script allows you to fetch Polymarket menu data locally on your machine and export it as JSON, avoiding network timeout issues that may occur on the server.

## Setup

1. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```

2. Set up environment variables:
   - Copy `.env.example` to `.env`:
     ```bash
     cp .env.example .env
     ```
   - Edit `.env` and fill in your credentials:
     - **Required**: `CLICKHOUSE_QUERY_ID`, `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD` (for Whale Moves)
     - **Required**: `CLOUDINARY_URL` (for image processing)
     - **Optional**: `DUB_API_KEY` (for link tracking, if not set will use direct URLs)
     - **Optional**: `POLYGRAPH_HEADER_PATH`, `POLYGRAPH_HEADER_LINK` (defaults provided)

   **Note**: The script will work without ClickHouse credentials, but Whale Moves will use placeholder data. Cloudinary is required for proper image processing.

## Usage

Basic usage (defaults to 10 items per section):
```bash
python fetch_menu_data.py
```

Custom number of items:
```bash
python fetch_menu_data.py --num-items 20
```

Skip Dub tracking links:
```bash
python fetch_menu_data.py --skip-dub
```

Custom output file:
```bash
python fetch_menu_data.py --output my_menu_data.json
```

## Output

The script generates a JSON file (default: `menu_data.json`) with the following structure:
```json
{
  "generated_at": "2025-11-19T...",
  "items": [
    {
      "id": 1,
      "category": "breaking_news",
      "label": "Breaking News",
      "emoji": "??",
      "data": {...},
      "url": "..."
    },
    ...
  ]
}
```

This JSON can then be uploaded to the frontend to populate the menu without needing to call the backend API.

