#!/usr/bin/env python3
"""
Kalshi Data Collection Script
Fetches and organizes market data from Kalshi's public API

Sections implemented:
- Ending Soon: Markets closing within the next few days
- Just Listed: Recently created markets
- Biggest Movers: Markets with largest 24h price changes (replaces "Breaking News")
- Hot Markets: Markets with highest 24h volume
- Sports Events: Sports-related markets

Note: Whale Moves is NOT implemented as Kalshi's API does not expose trader identity.
"""

import argparse
import json
import sys
from datetime import datetime, timezone
from typing import Dict, List, Any, Optional
import requests
from collections import defaultdict

# Kalshi API base URL (works for all markets, not just elections)
BASE_URL = "https://api.elections.kalshi.com/trade-api/v2"


def calculate_time_remaining(close_time_str: str) -> str:
    """Calculate time remaining until market closes"""
    try:
        close_time = datetime.fromisoformat(close_time_str.replace('Z', '+00:00'))
        now = datetime.now(timezone.utc)
        delta = close_time - now

        if delta.total_seconds() <= 0:
            return "Closed"
        elif delta.days > 0:
            return f"{delta.days}d"
        elif delta.seconds > 3600:
            hours = delta.seconds // 3600
            return f"{hours}h"
        else:
            minutes = delta.seconds // 60
            return f"{minutes}m"
    except Exception:
        return "Soon"


def calculate_time_since(created_time_str: str) -> str:
    """Calculate time since market was created"""
    try:
        if not created_time_str:
            return "Recently"

        created_time = datetime.fromisoformat(created_time_str.replace('Z', '+00:00'))
        now = datetime.now(timezone.utc)
        delta = now - created_time
        total_seconds = delta.total_seconds()

        if delta.days > 30:
            months = delta.days // 30
            return f"{months}mo ago"
        elif delta.days > 0:
            return f"{delta.days}d ago"
        elif total_seconds > 3600:
            hours = int(total_seconds // 3600)
            return f"{hours}h ago"
        elif total_seconds > 60:
            minutes = int(total_seconds // 60)
            return f"{minutes}m ago"
        else:
            return "Just now"
    except Exception:
        return "Recently"


class KalshiDataGenerator:
    """Main class for collecting and organizing Kalshi market data"""

    # Keywords to exclude for non-sports/non-weather sections
    WEATHER_KEYWORDS = [
        'temperature', 'degrees', 'rain', 'snow', 'weather', 'storm',
        'hurricane', 'tornado', 'hotter', 'colder', 'warmest', 'coldest',
        'precipitation', 'humidity', 'forecast', 'climate', 'kxhighny',
        'kxlowny', 'kxhighla', 'kxhighchi', 'temp'
    ]

    SPORTS_KEYWORDS = [
        'vs.', ' vs ', 'NFL', 'NBA', 'MLB', 'NHL', 'UFC', 'MMA',
        'Soccer', 'Football', 'Basketball', 'Baseball', 'Hockey',
        'Tennis', 'Golf', 'Boxing', 'Premier League', 'Champions League',
        'World Cup', 'Super Bowl', 'fight', 'bout', 'F1', 'Racing',
        'tournament', 'championship', 'Rookie of the Year', 'MVP',
        'Heisman', 'playoffs', 'ncaa', 'bowl game'
    ]

    CRYPTO_KEYWORDS = [
        'bitcoin', 'ethereum', 'btc', 'eth', 'solana', 'sol', 'xrp',
        'crypto', 'doge', 'cardano', 'bnb', 'polygon', 'avalanche', 'spotify', 'netflix'
    ]

    def __init__(self, num_items: int = 10):
        """Initialize with number of items per section"""
        self.num_items = num_items
        self.menu_items = {}
        self.event_metadata_cache = {}
        self.all_markets = []  # Cache for all markets from events endpoint

    def _api_get(self, endpoint: str, params: Optional[Dict] = None) -> Dict:
        """Make a GET request to the Kalshi API"""
        url = f"{BASE_URL}{endpoint}"
        try:
            response = requests.get(url, params=params, timeout=15)
            response.raise_for_status()
            return response.json()
        except requests.exceptions.RequestException as e:
            print(f"   Warning: API request failed: {e}")
            return {}

    def _fetch_all_events(self) -> List[Dict]:
        """Fetch all events (15 calls, 200 events per call = 3000 events) and flatten to markets"""
        print("Fetching events from Kalshi API (15 calls, 200 events each)...")
        all_events = []
        cursor = None
        page_count = 0
        max_pages = 15

        while page_count < max_pages:
            params = {
                "status": "open",
                "limit": 200,
                "with_nested_markets": "true"
            }
            if cursor:
                params["cursor"] = cursor

            data = self._api_get("/events", params)
            events = data.get("events", [])
            
            if not events:
                break
                
            all_events.extend(events)
            page_count += 1
            cursor = data.get("cursor", "")
            
            if not cursor:
                break
            print(f"   Fetched page {page_count}/{max_pages} ({len(events)} events, {len(all_events)} total)")

        print(f"   Total events fetched: {len(all_events)}")
        
        # Flatten events into markets, preserving series_ticker from parent event
        all_markets = []
        for event in all_events:
            series_ticker = event.get("series_ticker", "")
            event_category = event.get("category", "")
            markets = event.get("markets", [])
            
            for market in markets:
                # Add series_ticker from parent event to each market
                market_with_series = market.copy()
                market_with_series["series_ticker"] = series_ticker
                market_with_series["event_category"] = event_category
                all_markets.append(market_with_series)
        
        print(f"   Total markets extracted: {len(all_markets)}")
        return all_markets

    def _fetch_all_markets(self, status: str = "open", limit: int = 1000) -> List[Dict]:
        """Fetch all markets with pagination support (for biggest movers which needs previous_price)"""
        all_markets = []
        cursor = None

        while True:
            params = {"status": status, "limit": min(limit, 1000), "mve_filter": "exclude"}
            if cursor:
                params["cursor"] = cursor

            data = self._api_get("/markets", params)
            markets = data.get("markets", [])

            if not markets:
                break
                
            all_markets.extend(markets)

            cursor = data.get("cursor", "")
            if not cursor or len(markets) < params["limit"]:
                break
            
            if len(all_markets) >= limit:
                break

        return all_markets[:limit]

    def _fetch_event_metadata(self, event_ticker: str) -> Dict:
        """Fetch event metadata including images"""
        if event_ticker in self.event_metadata_cache:
            return self.event_metadata_cache[event_ticker]

        try:
            data = self._api_get(f"/events/{event_ticker}/metadata")
            self.event_metadata_cache[event_ticker] = data
            return data
        except Exception:
            return {}

    def _enrich_with_images(self, markets: List[Dict]) -> List[Dict]:
        """Fetch and add images for a list of markets (call only on final items)"""
        if not markets:
            return markets
        
        print(f"   Fetching images for {len(markets)} markets...")
        for market in markets:
            event_ticker = market.get("event_ticker", "")
            if event_ticker:
                metadata = self._fetch_event_metadata(event_ticker)
                market["image"] = metadata.get("image_url", "")
            else:
                market["image"] = ""
        return markets

    def _is_weather_market(self, title: str, ticker: str) -> bool:
        """Check if market is weather-related"""
        title_lower = title.lower()
        ticker_lower = ticker.lower()
        return any(kw.lower() in title_lower or kw.lower() in ticker_lower
                   for kw in self.WEATHER_KEYWORDS)

    def _is_sports_market(self, title: str, ticker: str, category: str = "") -> bool:
        """Check if market is sports-related"""
        title_lower = title.lower()
        ticker_lower = ticker.lower()
        category_lower = category.lower() if category else ""

        if category_lower == "sports":
            return True

        return any(kw.lower() in title_lower or kw.lower() in ticker_lower
                   for kw in self.SPORTS_KEYWORDS)

    def _is_crypto_market(self, title: str, ticker: str) -> bool:
        """Check if market is crypto-related"""
        title_lower = title.lower()
        ticker_lower = ticker.lower()
        return any(kw.lower() in title_lower or kw.lower() in ticker_lower
                   for kw in self.CRYPTO_KEYWORDS)

    def fetch_ending_soon(self, markets: List[Dict]) -> List[Dict[str, Any]]:
        """Fetch markets ending soon - excludes sports, weather, crypto"""
        print("Filtering markets ending soon...")

        now = datetime.now(timezone.utc)
        max_close_ts = int(now.timestamp() + (3 * 24 * 60 * 60))

        # Filter and process (without images)
        valid_markets = []
        event_ticker_to_market = {}  # For deduplication by event_ticker
        
        for market in markets:
            title = market.get("title", "")
            ticker = market.get("ticker", "")
            category = market.get("category", "") or market.get("event_category", "")
            event_ticker = market.get("event_ticker", "")

            if self._is_weather_market(title, ticker):
                continue
            if self._is_sports_market(title, ticker, category):
                continue
            if self._is_crypto_market(title, ticker):
                continue

            close_time = market.get("close_time", "")
            if not close_time or not event_ticker:
                continue
            
            # Filter by close time
            try:
                close_dt = datetime.fromisoformat(close_time.replace('Z', '+00:00'))
                close_ts = int(close_dt.timestamp())
                if close_ts < now.timestamp() or close_ts > max_close_ts:
                    continue
            except Exception:
                continue

            market_data = {
                "title": title,
                "ticker": ticker,
                "event_ticker": event_ticker,
                "series_ticker": market.get("series_ticker", ""),
                "slug": event_ticker.lower(),
                "close_time": close_time,
                "time_remaining": calculate_time_remaining(close_time),
                "volume": market.get("volume", 0),
                "volume_24h": market.get("volume_24h", 0),
                "yes_bid": market.get("yes_bid", 0),
                "yes_ask": market.get("yes_ask", 0),
                "last_price": market.get("last_price", 0),
                "liquidity": market.get("liquidity", 0),
                "category": category
            }

            # Deduplicate by event_ticker - keep the one with highest volume_24h
            if event_ticker not in event_ticker_to_market:
                event_ticker_to_market[event_ticker] = market_data
            else:
                if market_data["volume_24h"] > event_ticker_to_market[event_ticker]["volume_24h"]:
                    event_ticker_to_market[event_ticker] = market_data

        # Convert dict values to list
        valid_markets = list(event_ticker_to_market.values())

        # Sort by volume_24h (highest first)
        valid_markets.sort(key=lambda x: x["volume_24h"], reverse=True)
        
        # Take top N and THEN fetch images
        final_markets = valid_markets[:self.num_items]
        final_markets = self._enrich_with_images(final_markets)

        print(f"   Found {len(valid_markets)} total, returning top {len(final_markets)}")
        return final_markets

    def fetch_just_listed(self, markets: List[Dict]) -> List[Dict[str, Any]]:
        """Fetch recently created markets - excludes sports, weather, crypto"""
        print("Filtering newly listed markets...")

        now = datetime.now(timezone.utc)
        min_created_ts = int(now.timestamp() - (14 * 24 * 60 * 60))

        # Filter and process (without images)
        valid_markets = []
        event_ticker_to_market = {}  # For deduplication by event_ticker
        
        for market in markets:
            title = market.get("title", "")
            ticker = market.get("ticker", "")
            category = market.get("category", "") or market.get("event_category", "")
            event_ticker = market.get("event_ticker", "")

            if self._is_weather_market(title, ticker):
                continue
            if self._is_sports_market(title, ticker, category):
                continue
            if self._is_crypto_market(title, ticker):
                continue

            open_time = market.get("open_time", "")
            if not event_ticker or not open_time:
                continue
            
            # Filter by open time (use open_time instead of created_time)
            try:
                open_dt = datetime.fromisoformat(open_time.replace('Z', '+00:00'))
                open_ts = int(open_dt.timestamp())
                if open_ts < min_created_ts:
                    continue
            except Exception:
                continue

            market_data = {
                "title": title,
                "ticker": ticker,
                "event_ticker": event_ticker,
                "series_ticker": market.get("series_ticker", ""),
                "slug": event_ticker.lower(),
                "created_time": open_time,  # Store open_time as created_time for compatibility
                "time_since": calculate_time_since(open_time),
                "volume": market.get("volume", 0),
                "volume_24h": market.get("volume_24h", 0),
                "yes_bid": market.get("yes_bid", 0),
                "yes_ask": market.get("yes_ask", 0),
                "last_price": market.get("last_price", 0),
                "liquidity": market.get("liquidity", 0),
                "category": category
            }

            # Deduplicate by event_ticker - keep the one with highest volume_24h
            if event_ticker not in event_ticker_to_market:
                event_ticker_to_market[event_ticker] = market_data
            else:
                if market_data["volume_24h"] > event_ticker_to_market[event_ticker]["volume_24h"]:
                    event_ticker_to_market[event_ticker] = market_data

        # Convert dict values to list
        valid_markets = list(event_ticker_to_market.values())

        # Sort by volume_24h (highest first)
        valid_markets.sort(key=lambda x: x["volume_24h"], reverse=True)

        # Take top N and THEN fetch images
        final_markets = valid_markets[:self.num_items]
        final_markets = self._enrich_with_images(final_markets)

        print(f"   Found {len(valid_markets)} total, returning top {len(final_markets)}")
        return final_markets

    def fetch_biggest_movers(self) -> List[Dict[str, Any]]:
        """
        Fetch markets with the biggest price movements in the last 24h.
        Uses last_price vs previous_price fields from Kalshi API.
        Uses /markets endpoint because /events endpoint doesn't include previous_price.
        """
        print("Fetching biggest movers (24h price change)...")

        markets = self._fetch_all_markets(status="open", limit=1000)
        
        # Debug: Check how many markets have previous_price data
        markets_with_prev_price = [m for m in markets if m.get("previous_price", 0) != 0]
        markets_with_last_price = [m for m in markets if m.get("last_price", 0) != 0]
        print(f"   Markets with previous_price data: {len(markets_with_prev_price)}/{len(markets)}")
        print(f"   Markets with last_price data: {len(markets_with_last_price)}/{len(markets)}")

        # Filter and calculate price changes (without images)
        movers = []
        event_ticker_to_market = {}  # For deduplication by event_ticker
        
        for market in markets:
            title = market.get("title", "")
            ticker = market.get("ticker", "")
            category = market.get("category", "")
            event_ticker = market.get("event_ticker", "")

            if self._is_weather_market(title, ticker):
                continue
            if self._is_sports_market(title, ticker, category):
                continue
            if self._is_crypto_market(title, ticker):
                continue

            if not event_ticker:
                continue

            last_price = market.get("last_price", 0) or 0
            previous_price = market.get("previous_price", 0) or 0
            volume_24h = market.get("volume_24h", 0) or 0

            if previous_price == 0 or last_price == 0:
                continue
            if volume_24h < 100:
                continue

            price_change = last_price - previous_price
            price_change_pct = ((last_price - previous_price) / previous_price) * 100

            if abs(price_change) < 3:
                continue

            market_data = {
                "title": title,
                "ticker": ticker,
                "event_ticker": event_ticker,
                "series_ticker": "",  # Markets endpoint doesn't have series_ticker
                "slug": event_ticker.lower(),
                "current_price": last_price,
                "previous_price": previous_price,
                "price_change": price_change,
                "price_change_pct": round(price_change_pct, 1),
                "volume_24h": volume_24h,
                "yes_bid": market.get("yes_bid", 0),
                "yes_ask": market.get("yes_ask", 0),
                "category": category
            }

            # Deduplicate by event_ticker - keep the one with highest absolute price change
            if event_ticker not in event_ticker_to_market:
                event_ticker_to_market[event_ticker] = market_data
            else:
                if abs(market_data["price_change"]) > abs(event_ticker_to_market[event_ticker]["price_change"]):
                    event_ticker_to_market[event_ticker] = market_data

        # Convert dict values to list
        movers = list(event_ticker_to_market.values())

        # Sort by absolute price change (biggest movers first)
        movers.sort(key=lambda x: abs(x["price_change"]), reverse=True)

        # Take top N and THEN fetch images
        final_markets = movers[:self.num_items]
        final_markets = self._enrich_with_images(final_markets)

        print(f"   Found {len(movers)} total, returning top {len(final_markets)}")
        return final_markets

    def fetch_hot_markets(self, markets: List[Dict]) -> List[Dict[str, Any]]:
        """Fetch markets with highest 24h volume - excludes weather and sports"""
        print("Filtering hot markets (by 24h volume)...")

        # Filter by volume (without images)
        hot_markets = []
        event_ticker_to_market = {}  # For deduplication by event_ticker
        
        for market in markets:
            title = market.get("title", "")
            ticker = market.get("ticker", "")
            category = market.get("category", "") or market.get("event_category", "")
            event_ticker = market.get("event_ticker", "")

            if self._is_weather_market(title, ticker):
                continue
            
            # Exclude sports markets (they are handled separately in sports_events)
            if self._is_sports_market(title, ticker, category):
                continue

            if not event_ticker:
                continue

            volume_24h = market.get("volume_24h", 0) or 0
            if volume_24h < 100:
                continue

            market_data = {
                "title": title,
                "ticker": ticker,
                "event_ticker": event_ticker,
                "series_ticker": market.get("series_ticker", ""),
                "slug": event_ticker.lower(),
                "volume_24h": volume_24h,
                "volume": market.get("volume", 0),
                "yes_bid": market.get("yes_bid", 0),
                "yes_ask": market.get("yes_ask", 0),
                "last_price": market.get("last_price", 0),
                "liquidity": market.get("liquidity", 0),
                "category": category
            }

            # Deduplicate by event_ticker - keep the one with highest volume_24h
            if event_ticker not in event_ticker_to_market:
                event_ticker_to_market[event_ticker] = market_data
            else:
                if market_data["volume_24h"] > event_ticker_to_market[event_ticker]["volume_24h"]:
                    event_ticker_to_market[event_ticker] = market_data

        # Convert dict values to list
        hot_markets = list(event_ticker_to_market.values())

        # Sort by 24h volume (highest first)
        hot_markets.sort(key=lambda x: x["volume_24h"], reverse=True)

        # Take top N and THEN fetch images
        final_markets = hot_markets[:self.num_items]
        final_markets = self._enrich_with_images(final_markets)

        print(f"   Found {len(hot_markets)} total, returning top {len(final_markets)}")
        return final_markets

    def fetch_sports_events(self, markets: List[Dict]) -> List[Dict[str, Any]]:
        """Fetch sports-related markets"""
        print("Filtering sports events...")

        # Filter for sports (without images)
        sports_markets = []
        event_ticker_to_market = {}  # For deduplication by event_ticker
        
        for market in markets:
            title = market.get("title", "")
            ticker = market.get("ticker", "")
            category = market.get("category", "") or market.get("event_category", "")
            event_ticker = market.get("event_ticker", "")

            if not self._is_sports_market(title, ticker, category):
                continue

            if not event_ticker:
                continue

            # Determine sport type
            sport = "Sports"
            title_lower = title.lower()
            if any(x in title_lower for x in ["nfl", "football", "packers", "bears", "cowboys", "patriots", "super bowl"]):
                sport = "NFL"
            elif any(x in title_lower for x in ["nba", "basketball", "lakers", "celtics", "warriors"]):
                sport = "NBA"
            elif any(x in title_lower for x in ["mlb", "baseball", "yankees", "dodgers"]):
                sport = "MLB"
            elif any(x in title_lower for x in ["nhl", "hockey"]):
                sport = "NHL"
            elif any(x in title_lower for x in ["ufc", "mma", "fight", "boxing"]):
                sport = "UFC/MMA"
            elif any(x in title_lower for x in ["soccer", "premier league", "champions league", "world cup"]):
                sport = "Soccer"
            elif "golf" in title_lower:
                sport = "Golf"
            elif any(x in title_lower for x in ["tennis", "wimbledon"]):
                sport = "Tennis"
            elif any(x in title_lower for x in ["f1", "racing", "nascar"]):
                sport = "Racing"

            market_data = {
                "title": title,
                "ticker": ticker,
                "event_ticker": event_ticker,
                "series_ticker": market.get("series_ticker", ""),
                "slug": event_ticker.lower(),
                "close_time": market.get("close_time", ""),
                "time_remaining": calculate_time_remaining(market.get("close_time", "")),
                "volume": market.get("volume", 0),
                "volume_24h": market.get("volume_24h", 0),
                "yes_bid": market.get("yes_bid", 0),
                "yes_ask": market.get("yes_ask", 0),
                "last_price": market.get("last_price", 0),
                "sport": sport
            }

            # Deduplicate by event_ticker - keep the one with highest volume_24h
            if event_ticker not in event_ticker_to_market:
                event_ticker_to_market[event_ticker] = market_data
            else:
                if market_data["volume_24h"] > event_ticker_to_market[event_ticker]["volume_24h"]:
                    event_ticker_to_market[event_ticker] = market_data

        # Convert dict values to list
        sports_markets = list(event_ticker_to_market.values())

        # Sort by volume_24h (highest first)
        sports_markets.sort(key=lambda x: x.get("volume_24h", 0), reverse=True)

        # Take top N and THEN fetch images
        final_markets = sports_markets[:self.num_items]
        final_markets = self._enrich_with_images(final_markets)

        print(f"   Found {len(sports_markets)} total, returning top {len(final_markets)}")
        return final_markets

    def display_menu(self) -> None:
        """Display the menu of available markets"""
        self.build_menu(verbose=True)

    def build_menu(self, verbose: bool = False) -> List[Dict[str, Any]]:
        """Populate structured menu entries and optionally print them."""
        # Fetch all events once and flatten to markets
        if not self.all_markets:
            self.all_markets = self._fetch_all_events()
        
        # Process sports_events first, then hot_markets (to exclude sports)
        sections = [
            ("ending_soon", "Ending Soon", self.fetch_ending_soon, "⏰"),
            ("just_listed", "New", self.fetch_just_listed, "🆕"),
            ("biggest_movers", "Biggest Movers", self.fetch_biggest_movers, "📈"),
            ("sports_events", "Top Sports", self.fetch_sports_events, "🏆"),  # Process sports first
            ("hot_markets", "Hot Markets", self.fetch_hot_markets, "🔥"),  # Then hot markets (excludes sports)
        ]

        if verbose:
            print("\n" + "=" * 60)
            print("KALSHI DATA MENU")
            print("=" * 60)

        menu_entries: List[Dict[str, Any]] = []
        counter = 1
        self.menu_items = {}

        for key, label, fetcher, emoji in sections:
            # Biggest movers uses markets endpoint separately, others use events dataset
            if key == "biggest_movers":
                items = fetcher()
            else:
                items = fetcher(self.all_markets)

            if verbose:
                print(f"\n{emoji} {label.upper()}")
                print("-" * 40)

            for item in items:
                self.menu_items[counter] = (key, item)
                url = f"https://kalshi.com/markets/{item.get('event_ticker', '').lower()}"

                menu_entries.append({
                    "id": counter,
                    "category": key,
                    "label": label,
                    "emoji": emoji,
                    "data": item,
                    "url": url,
                })

                if verbose:
                    title = item.get("title", "Untitled")
                    print(f"{counter}. {title}")

                    if key == "biggest_movers":
                        change = item.get("price_change", 0)
                        change_pct = item.get("price_change_pct", 0)
                        sign = "+" if change > 0 else ""
                        print(f"   {sign}{change}¢ ({sign}{change_pct}%) | Vol 24h: {item.get('volume_24h', 0):,}")
                    elif key == "ending_soon":
                        print(f"   Ends: {item.get('time_remaining', 'Soon')} | Price: {item.get('last_price', 0)}¢")
                    elif key == "just_listed":
                        print(f"   Listed: {item.get('time_since', 'Recently')} | Price: {item.get('last_price', 0)}¢")
                    elif key == "hot_markets":
                        print(f"   Vol 24h: {item.get('volume_24h', 0):,} | Price: {item.get('last_price', 0)}¢")
                    elif key == "sports_events":
                        print(f"   {item.get('sport', 'Sports')} | {item.get('time_remaining', 'Soon')}")

                counter += 1

        if verbose:
            print("\n" + "=" * 60)

        return menu_entries

    def get_user_selections(self) -> List[tuple]:
        """Get user's market selections with optional 's' suffix for sports section"""
        print("\n>>> Enter Your Selections (comma-separated numbers):")
        print("    Example: 2, 3, 4, 9, 10, 35")
        print("    Add 's' to move to Sports section: 21s, 25s")
        print("    Or press Enter to skip selection")
        print("    Or input 'z' to go back\n")

        user_input = input(">>> ").strip()

        if user_input.lower() == 'z':
            return 'BACK'

        if not user_input:
            return []

        try:
            valid_selections = []
            for item in user_input.split(','):
                item = item.strip()

                force_sports = False
                if item.endswith('s') or item.endswith('S'):
                    force_sports = True
                    item = item[:-1]

                sel = int(item)
                if sel in self.menu_items:
                    valid_selections.append((sel, force_sports))
                else:
                    print(f"Warning: Selection {sel} is invalid (out of range)")

            return valid_selections
        except ValueError:
            print("Error: Invalid input. Please enter comma-separated numbers.")
            return self.get_user_selections()

    def organize_selections(self, selections: List[tuple]) -> Dict[str, List[Dict]]:
        """Organize selected markets by category with sports override support"""
        organized = defaultdict(list)

        for item in selections:
            if isinstance(item, tuple):
                sel, force_sports = item
            else:
                sel = item
                force_sports = False

            category, market_data = self.menu_items[sel]

            if force_sports and category != "sports_events":
                print(f"   Moving item {sel} from {category} to sports section")
                category = "sports_events"

            organized[category].append(market_data)

        return organized

    def export_json(self, filename: str = "kalshi_data.json") -> None:
        """Export all fetched data to JSON"""
        menu_entries = self.build_menu(verbose=False)

        output = {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "source": "Kalshi API",
            "sections": {}
        }

        for entry in menu_entries:
            category = entry["category"]
            if category not in output["sections"]:
                output["sections"][category] = {
                    "label": entry["label"],
                    "emoji": entry["emoji"],
                    "items": []
                }
            output["sections"][category]["items"].append(entry["data"])

        with open(filename, 'w') as f:
            json.dump(output, f, indent=2)

        print(f"\n✅ Data exported to {filename}")

    def run(self):
        """Main execution flow"""
        print("\nStarting Kalshi Data Collection")
        print(f"   Items per section: {self.num_items}")

        self.display_menu()
        selections = self.get_user_selections()

        if selections == 'BACK':
            print("\n⚠️  Can't go back - this is the first step")
            return

        if not selections:
            print("\nWarning: No selections made. Exiting.")
            return

        print(f"\nSelected items: {[s[0] if isinstance(s, tuple) else s for s in selections]}")
        organized = self.organize_selections(selections)

        print("\n✅ Data collection complete!")
        print(f"   Total sections: {len(organized)}")
        print(f"   Total items: {len(selections)}")

        for category, items in organized.items():
            print(f"   • {category}: {len(items)} items")

        print(f"\n🎉 Done! Data is ready for use.")


def main():
    """Main entry point"""
    parser = argparse.ArgumentParser(description='Collect Kalshi Market Data')
    parser.add_argument(
        'num_items',
        type=int,
        nargs='?',
        default=10,
        help='Number of items per section (default: 10)'
    )
    parser.add_argument(
        '--selections',
        type=str,
        help='Comma-separated list of selections (e.g., "1,3,5,7,10")'
    )
    parser.add_argument(
        '--export',
        type=str,
        help='Export all data to JSON file (e.g., --export data.json)'
    )
    parser.add_argument(
        '--no-interactive',
        action='store_true',
        help='Run without interactive selection (use with --export)'
    )

    args = parser.parse_args()

    if args.num_items < 1:
        print("Error: Number of items must be at least 1")
        sys.exit(1)

    if args.num_items > 50:
        print("Warning: Large number of items may slow down API requests")

    generator = KalshiDataGenerator(num_items=args.num_items)

    if args.export:
        generator.export_json(args.export)
        return

    if args.selections:
        generator.display_menu()

        valid_selections = []
        for item in args.selections.split(','):
            item = item.strip()
            force_sports = False
            if item.endswith('s') or item.endswith('S'):
                force_sports = True
                item = item[:-1]

            try:
                sel = int(item)
                if sel in generator.menu_items:
                    valid_selections.append((sel, force_sports))
                else:
                    print(f"Warning: Selection {sel} is invalid")
            except ValueError:
                print(f"Warning: Invalid selection '{item}'")

        if valid_selections:
            print(f"\nUsing command-line selections: {[s[0] for s in valid_selections]}")
            organized = generator.organize_selections(valid_selections)

            print("\n✅ Data collection complete!")
            print(f"   Total sections: {len(organized)}")
            print(f"   Total items: {len(valid_selections)}")
            for category, items in organized.items():
                print(f"   • {category}: {len(items)} items")
        return

    if not args.no_interactive:
        generator.run()


if __name__ == "__main__":
    main()