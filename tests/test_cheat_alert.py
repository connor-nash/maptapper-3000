import asyncio

import pytest

from cogs.listener import Listener
from config import MAXG_DISCORD_ID
import database as db


class FakeAuthor:
    def __init__(self, user_id: str, display_name: str):
        self.id = int(user_id)
        self.display_name = display_name
        self.bot = False


class FakeChannel:
    def __init__(self, channel_id: int = 999):
        self.id = channel_id
        self.sent_embeds = []

    async def send(self, content=None, embed=None, **_):
        if embed is not None:
            self.sent_embeds.append(embed)


class FakeMessage:
    def __init__(self, author: FakeAuthor, channel: FakeChannel, content: str):
        self.author = author
        self.channel = channel
        self.guild = object()
        self.content = content
        self.reactions = []

    async def add_reaction(self, emoji: str):
        self.reactions.append(emoji)


@pytest.fixture
def listener_env(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", str(tmp_path / "test_cheat.db"))
    asyncio.run(db.init_db())
    asyncio.run(db.set_config("score_channel_id", "999"))
    channel = FakeChannel(999)
    return Listener(bot=None), channel


def _share(month_day: str, rounds: list[int]) -> str:
    weights = [1, 1, 2, 3, 3]
    total = sum(r * w for r, w in zip(rounds, weights))
    rounds_line = " ".join(f"{r}🔥" for r in rounds)
    return f"www.maptap.gg {month_day}\n{rounds_line}\nFinal score: {total}"


def test_cheat_alert_only_fires_once_for_maxg_above_930(listener_env):
    listener, channel = listener_env
    maxg = FakeAuthor(MAXG_DISCORD_ID, "MaxG")
    other = FakeAuthor("1234567890", "Connor")

    # Another player > 930 does NOT trigger
    msg_other = FakeMessage(other, channel, _share("December 1", [98, 98, 98, 98, 98]))
    asyncio.run(listener.on_message(msg_other))
    assert "🚨" not in msg_other.reactions
    assert not any(e.title == "🚨 CHEATING DETECTED" for e in channel.sent_embeds)

    # MaxG at exactly 930 does NOT trigger (93*10 = 930)
    msg_930 = FakeMessage(maxg, channel, _share("December 1", [93, 93, 93, 93, 93]))
    asyncio.run(listener.on_message(msg_930))
    assert "🚨" not in msg_930.reactions
    assert not any(e.title == "🚨 CHEATING DETECTED" for e in channel.sent_embeds)

    # MaxG > 930 triggers once with 🚨 reaction + embed, and score still saves
    # [93, 93, 93, 93, 98] -> 93+93+186+279+294 = 945
    msg_945 = FakeMessage(maxg, channel, _share("December 2", [93, 93, 93, 93, 98]))
    asyncio.run(listener.on_message(msg_945))
    assert "✅" in msg_945.reactions
    assert "🚨" in msg_945.reactions
    cheat_embeds = [e for e in channel.sent_embeds if e.title == "🚨 CHEATING DETECTED"]
    assert len(cheat_embeds) == 1
    assert "945" in cheat_embeds[0].description

    # Score is stored normally in DB
    player = asyncio.run(db.get_player_by_discord_id(MAXG_DISCORD_ID))
    saved = asyncio.run(db.get_score(player["id"], "2026-12-02"))
    assert saved is not None and saved["final_score"] == 945

    # Subsequent MaxG > 930 does NOT trigger a second time
    msg_960 = FakeMessage(maxg, channel, _share("December 3", [96, 96, 96, 96, 96]))
    asyncio.run(listener.on_message(msg_960))
    assert "🚨" not in msg_960.reactions
    assert len([e for e in channel.sent_embeds if e.title == "🚨 CHEATING DETECTED"]) == 1
