"""Offline checks for the Mac's optional ChatGPT plan. No accounts or traffic."""

import json
from unittest.mock import MagicMock, patch

import pytest

from pikaraoke.lib import chatgpt_plan as plan


@pytest.fixture(autouse=True)
def private_account(tmp_path, monkeypatch):
    monkeypatch.setattr(plan, "_directory", lambda: tmp_path / "private")
    monkeypatch.setattr(
        plan.requests,
        "post",
        MagicMock(side_effect=AssertionError("No live OpenAI calls")),
    )
    monkeypatch.setattr(
        plan.requests,
        "get",
        MagicMock(side_effect=AssertionError("No live OpenAI calls")),
    )


def exchange(**updates):
    return {
        "token_type": "Bearer",
        "access_token": "demo",
        "refresh_token": "renew",
        "id_token": "identity",
        "expires_in": 3600,
        "scope": "openid resource.invoke chatgpt.tokens.use.direct",
        **updates,
    }


def response(data):
    res = MagicMock(status_code=200)
    res.json.return_value = data
    return res


def test_callback_binds_registration_to_attempt():
    assert plan._callback("state=bad&code=one&client_id=xyz", "current", None) is None
    assert plan._callback("state=ok&code=one&client_id=xyz", "ok", None) == (
        "xyz",
        "one",
    )
    assert plan._callback("state=ok&code=two", "ok", "xyz") == ("xyz", "two")
    for query in (
        "state=ok&code=two&client_id=other",
        "state=ok&code=c&code=d",
        "state=ok&error=access_denied",
    ):
        with pytest.raises(plan.PlanError):
            plan._callback(query, "ok", "xyz")


@patch.object(plan, "_identity", return_value="verified-user")
@patch.object(
    plan,
    "_authorize",
    return_value=("issued", "example", "http://127.0.0.1:4555/auth/callback"),
)
def test_connect_rotate_revoke_and_reuse_registration(authorize, identity):
    with patch.object(plan.requests, "post", return_value=response(exchange())) as post:
        plan.connect()
        params = post.call_args.kwargs["data"]
        assert params["grant_type"] == "authorization_code"
        assert params["code_verifier"] == authorize.call_args.args[-1]
        assert params["client_id"] == "issued"
        identity.assert_called_once_with(
            "identity", "issued", authorize.call_args.args[-2]
        )
    assert plan.connected()
    profile = plan._read("session.json")
    folder = plan._directory()
    assert folder.stat().st_mode & 0o777 == 0o700
    assert (folder / "session.json").stat().st_mode & 0o777 == 0o600
    registration = plan._read("registration.json")
    assert registration["host_id"].startswith("urn:uuid:")
    assert "token" not in str(registration)
    assert plan._access() == "demo"
    plan._save("session.json", dict(profile, expires_at=0))
    updated = exchange(access_token="changed", refresh_token="rotated")
    del updated["id_token"]
    del updated["scope"]
    with patch.object(plan.requests, "post", return_value=response(updated)) as post:
        assert plan._access() == "changed"
        assert post.call_args.kwargs["data"]["refresh_token"] == "renew"
    assert plan._read("session.json")["refresh_token"] == "rotated"
    with (
        patch.object(plan, "_endpoint", return_value=plan.ISSUER + "/revoke"),
        patch.object(plan.requests, "post", return_value=response(None)) as post,
    ):
        assert plan.disconnect()
        assert post.call_args.kwargs["data"]["token"] == "rotated"
    assert not plan.connected()
    assert plan._read("registration.json") == registration


@pytest.mark.parametrize(
    "auth",
    [
        exchange(scope="openid profile email"),
        exchange(id_token="bad"),
        exchange(token_type="other"),
    ],
)
def test_missing_permission_or_changed_account(auth):
    with (
        patch.object(plan.requests, "post", return_value=response(auth)),
        patch.object(plan, "_identity", return_value="different"),
        pytest.raises(plan.PlanError),
    ):
        plan._exchange("client", {}, {"subject": "first"}, "nonce")
    assert not plan.connected()


def test_identity_verification_and_nonce_with_local_signing_key():
    jwt = pytest.importorskip("jwt")
    rsa = pytest.importorskip("cryptography.hazmat.primitives.asymmetric.rsa")
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    claims = {
        "iss": plan.ISSUER,
        "aud": "club",
        "sub": "verified",
        "nonce": "random",
        "exp": int(plan.time.time()) + 60,
    }
    encoded = jwt.encode(claims, key, algorithm="RS256")
    with (
        patch.object(plan, "_endpoint", return_value=plan.ISSUER + "/keys"),
        patch.object(jwt, "PyJWKClient") as jwks,
    ):
        jwks.return_value.get_signing_key_from_jwt.return_value.key = key.public_key()
        assert plan._identity(encoded, "club", "random") == "verified"
        for client, nonce in [("different", "random"), ("club", "other")]:
            with pytest.raises(plan.PlanError):
                plan._identity(encoded, client, nonce)


@patch.object(plan, "_access", return_value="synthetic-token")
def test_streamed_draft_uses_only_the_plan_and_requires_completion(access):
    catalog = response(
        {
            "models": [
                {"visibility": "hide", "slug": "private"},
                {"visibility": "list", "slug": "eligible"},
            ]
        }
    )
    stream = MagicMock(status_code=200)
    stream.__enter__.return_value = stream
    rows = [
        b'data: {"type":"response.output_text.delta","delta":"draft"}',
        b'data: {"type":"response.completed"}',
    ]
    stream.iter_lines.return_value = rows
    with (
        patch.object(plan.requests, "get", return_value=catalog),
        patch.object(plan.requests, "post", return_value=stream) as post,
    ):
        assert plan.draft({"input": "[]", "max_output_tokens": 20}) == "draft"
        sent = post.call_args.kwargs
        assert sent["json"] == {
            "model": "eligible",
            "input": [{"role": "user", "content": "[]"}],
            "stream": True,
            "store": False,
        }
        assert "synthetic-token" not in json.dumps(sent["json"])
        assert sent["allow_redirects"] is False
        stream.iter_lines.return_value = rows[:1]
        with pytest.raises(plan.PlanError, match="incomplete"):
            plan.draft({"input": "[]"})
        stream.status_code = 429
        with pytest.raises(plan.PlanError, match="Manage usage"):
            plan.draft({"input": "[]"})


def test_revocation_failure_still_clears_local_session():
    with plan._locked():
        plan._save("session.json", exchange(client_id="issued"))
    with (
        patch.object(plan, "_endpoint", side_effect=plan.requests.ConnectionError),
        patch.object(plan.time, "sleep"),
    ):
        assert plan.disconnect() is False
        assert not plan.connected()
