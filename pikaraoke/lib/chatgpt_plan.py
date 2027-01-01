"""Optional Sign in with ChatGPT for local, open-source Karaoke Club installs.

Only the local command can start authorization or change the account. The phone
can request a reviewed draft, never supply a URL, credential, model or prompt.
https://developers.openai.com/siwc/token-sharing-open-source
"""

import base64
import hashlib
import json
import os
import secrets
import sys
import time
import webbrowser
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import parse_qs, urlencode, urlsplit
from uuid import uuid4

import requests

ISSUER = "https://auth.openai.com"
RESOURCE = "https://api.openai.com/v1"
TOKEN = ISSUER + "/api/accounts/oauth/token"
USAGE = "https://chatgpt.com/settings/usage"
SCOPE = "chatgpt.tokens.use.direct"
REQUIRED = {"resource.invoke", SCOPE}
CALLBACK = "/auth/callback"
TIMEOUT = (4, 12)


class PlanError(Exception):
    """An instruction that can be shared with a host without revealing secrets."""


def _directory():
    return Path.home() / "Library/Application Support/Karaoke Club/chatgpt"


def connected():
    # Never deserialize tokens during a phone status poll.
    return os.name == "posix" and (_directory() / "session.json").is_file()


@contextmanager
def _locked():
    import fcntl

    folder = _directory()
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    if folder.is_symlink() or folder.stat().st_uid != os.getuid():
        raise PlanError("Check the local account folder permissions.")
    folder.chmod(0o700)
    with (folder / "session.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise PlanError(
                "A ChatGPT connection change is already in progress."
            ) from None
        yield


def _save(name, value):
    folder = _directory()
    with NamedTemporaryFile("w", dir=folder, delete=False, encoding="utf8") as out:
        temporary = Path(out.name)
        try:
            json.dump(value, out)
            out.flush()
            os.fsync(out.fileno())
            os.replace(temporary, folder / name)
        finally:
            temporary.unlink(missing_ok=True)


def _read(name):
    file = _directory() / name
    if not file.exists():
        return {}
    if file.is_symlink() or file.stat().st_mode & 0o077:
        raise PlanError("Private ChatGPT files must be readable only by your user account.")
    return json.loads(file.read_text(encoding="utf8"))


def _metadata():
    result = requests.get(ISSUER + "/.well-known/openid-configuration", timeout=TIMEOUT)
    result.raise_for_status()
    config = result.json()
    if config["issuer"] != ISSUER:
        raise PlanError("Unexpected identity provider.")
    return config


def _endpoint(name):
    endpoint = _metadata()[name]
    if not endpoint.startswith(ISSUER + "/"):
        raise PlanError("Unexpected authorization service.")
    return endpoint


def _identity(encoded, client_id, nonce):
    import jwt

    try:
        jwks = jwt.PyJWKClient(_endpoint("jwks_uri"), timeout=6)
        signing_key = jwks.get_signing_key_from_jwt(encoded)
        claims = jwt.decode(
            encoded,
            signing_key.key,
            algorithms=["RS256"],
            audience=client_id,
            issuer=ISSUER,
            options={"require": ["iss", "aud", "exp", "sub"]},
        )
    except jwt.PyJWTError:
        raise PlanError(
            "Could not verify the ChatGPT identity. Reconnect on the host computer."
        ) from None
    if nonce is not None and claims.get("nonce") != nonce:
        raise PlanError("This sign-in belongs to another attempt.")
    if not claims["sub"] or claims.get("azp", client_id) != client_id:
        raise PlanError("ChatGPT returned a different account or application.")
    return claims["sub"]


def _exchange(client_id, fields, previous, nonce=None):
    result = requests.post(
        TOKEN,
        data={"client_id": client_id, "resource": RESOURCE, **fields},
        timeout=TIMEOUT,
        allow_redirects=False,
    )
    if result.status_code != 200:
        raise PlanError("ChatGPT sign-in needs attention. Reconnect on the host computer.")
    data = result.json()
    if not data.get("access_token") or data.get("token_type", "").lower() != "bearer":
        raise PlanError("ChatGPT did not return a usable connection.")
    scopes = (
        set(data["scope"].split())
        if "scope" in data
        else set(previous.get("scopes", []))
    )
    if not REQUIRED.issubset(scopes):
        raise PlanError(
            "ChatGPT plan usage was not enabled. Review permissions on the host computer."
        )
    # A refresh need not supply another ID token. An initial sign-in always must.
    subject = previous.get("subject")
    if nonce is not None or "id_token" in data:
        verified = _identity(data["id_token"], client_id, nonce)
        if subject and subject != verified:
            raise PlanError(
                "This is a different ChatGPT account. Keep the existing connection."
            )
        subject = verified
    refresh = data.get("refresh_token") or previous.get("refresh_token")
    lifetime = int(data["expires_in"])
    if not subject or not refresh or lifetime <= 0:
        raise PlanError("The ChatGPT connection was incomplete. Reconnect on the host computer.")
    return {
        "client_id": client_id,
        "subject": subject,
        "scopes": sorted(scopes),
        "access_token": data["access_token"],
        "refresh_token": refresh,
        "id_token": data.get("id_token") or previous.get("id_token"),
        "expires_at": time.time() + lifetime,
    }


def _callback(query, state, client_id):
    params = parse_qs(query, max_num_fields=20)
    if params.get("state") != [state]:
        return None
    if "error" in params:
        raise PlanError("ChatGPT sign-in was canceled or unavailable.")
    ids = params.get("client_id", [client_id])
    codes = params.get("code", [])
    if (
        len(ids) != 1
        or not ids[0]
        or (client_id and ids[0] != client_id)
        or len(codes) != 1
    ):
        raise PlanError("The ChatGPT sign-in response did not match the request.")
    return ids[0], codes[0]


def _authorize(registration, state, nonce, verifier):
    class Callback(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass  # Never log a callback URL.

        def do_GET(self):
            url = urlsplit(self.path)
            if url.path != CALLBACK or self.headers.get("Host") != address:
                self.send_error(404)
                return
            try:
                result = _callback(url.query, state, registration.get("client_id"))
            except PlanError as exc:
                result = exc
            except ValueError:
                result = None
            if not result:
                self.send_error(400)
                return
            self.server.result = result
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.end_headers()
            self.wfile.write(
                b"Return to Karaoke Club in Terminal to check the connection. You can close this tab."
            )

    with HTTPServer(("127.0.0.1", 0), Callback) as server:
        address = f"127.0.0.1:{server.server_port}"
        redirect = f"http://{address}{CALLBACK}"
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
        params = {
            "client_id": registration.get("client_id", "dynamic_agent_client"),
            "ext_agent_host_id": registration["host_id"],
            "response_type": "code",
            "redirect_uri": redirect,
            "scope": f"openid profile email offline_access resource.invoke {SCOPE}",
            "resource": RESOURCE,
            "state": state,
            "nonce": nonce,
            "code_challenge_method": "S256",
            "code_challenge": challenge.rstrip(b"=").decode(),
        }
        if not registration.get("client_id"):
            params["agent_name_hint"] = "Chuck & Deborah’s Karaoke Club"
        server.result = None
        server.timeout = 1
        Callback.timeout = 4
        if not webbrowser.open(ISSUER + "/api/accounts/authorize?" + urlencode(params)):
            raise PlanError("Open the connection helper in your desktop session.")
        deadline = time.monotonic() + 240
        while not server.result and time.monotonic() < deadline:
            server.handle_request()
        if isinstance(server.result, PlanError):
            raise server.result
        if not server.result:
            raise PlanError("ChatGPT sign-in timed out. Start again on the host computer.")
        return server.result[0], server.result[1], redirect


def connect():
    with _locked():
        registration = _read("registration.json")
        if not registration:
            registration = {"host_id": uuid4().urn}
            _save("registration.json", registration)
        state, nonce, verifier = (secrets.token_urlsafe(48) for _ in range(3))
        client_id, code, redirect = _authorize(registration, state, nonce, verifier)
        registration["client_id"] = client_id
        _save("registration.json", registration)
        profile = _exchange(
            client_id,
            {
                "grant_type": "authorization_code",
                "code": code,
                "code_verifier": verifier,
                "redirect_uri": redirect,
            },
            registration,
            nonce,
        )
        registration["subject"] = profile["subject"]
        _save("registration.json", registration)
        _save("session.json", profile)


def disconnect():
    with _locked():
        path = _directory() / "session.json"
        if not path.exists():
            return True
        try:
            profile = _read("session.json")
            for attempt in range(2):
                try:
                    response = requests.post(
                        _endpoint("revocation_endpoint"),
                        data={
                            "client_id": profile["client_id"],
                            "token": profile["refresh_token"],
                            "token_type_hint": "refresh_token",
                        },
                        timeout=TIMEOUT,
                        allow_redirects=False,
                    )
                    if response.status_code == 200:
                        return True
                    if response.status_code < 500:
                        return False
                except requests.RequestException:
                    pass
                if not attempt:
                    time.sleep(1)
        except (KeyError, ValueError, TypeError, PlanError):
            pass
        finally:
            path.unlink(missing_ok=True)
        return False


def _access():
    profile = _read("session.json")
    if not REQUIRED.issubset(profile.get("scopes", [])):
        raise PlanError("Connect ChatGPT on the host computer and allow plan usage first.")
    if profile["expires_at"] < time.time() + 90:
        profile = _exchange(
            profile["client_id"],
            {"grant_type": "refresh_token", "refresh_token": profile["refresh_token"]},
            profile,
        )
        _save("session.json", profile)
    return profile["access_token"]


def _check(response):
    if response.status_code == 429:
        raise PlanError(
            "ChatGPT limit reached. Open Manage usage or use the local script."
        )
    if response.status_code in (401, 403):
        raise PlanError("Review ChatGPT access on the host computer and reconnect.")
    if response.status_code != 200:
        raise PlanError(
            "ChatGPT is unavailable. Use the local script or try again later."
        )


def _stream(response):
    text = []
    length = 0
    for raw in response.iter_lines():
        if not raw.startswith(b"data:"):
            continue
        event = json.loads(raw[5:])
        kind = event.get("type")
        if kind == "response.output_text.delta":
            text.append(event["delta"])
            length += len(event["delta"])
            if length > 20000:
                break
        if kind == "response.completed":
            return "".join(text)
        if kind in ("response.failed", "response.incomplete", "error"):
            break
    raise PlanError(
        "The ChatGPT draft was incomplete. Preview the local script instead."
    )


def draft(payload):
    """Use the authorized account's model catalog. Never fall back to API billing."""
    with _locked():
        headers = {"Authorization": "Bearer " + _access()}
        catalog = requests.get(
            RESOURCE + "/models",
            headers=headers,
            timeout=TIMEOUT,
            allow_redirects=False,
        )
        _check(catalog)
        slugs = [
            m["slug"] for m in catalog.json()["models"] if m.get("visibility") == "list"
        ]
        if not slugs:
            raise PlanError("No available ChatGPT models. Review access on the host computer.")
        request = {
            **payload,
            "model": slugs[0],
            "stream": True,
            "store": False,
            "input": [{"role": "user", "content": payload["input"]}],
        }
        request.pop("max_output_tokens", None)
        with requests.post(
            RESOURCE + "/responses",
            headers=headers,
            json=request,
            stream=True,
            allow_redirects=False,
            timeout=(4, 22),
        ) as response:
            _check(response)
            return _stream(response)


def main():
    if sys.argv[1:] == ["--disconnect"]:
        if disconnect():
            print("Signed out of ChatGPT on this computer.")
        else:
            print(
                "Local tokens cleared. Remote revocation unconfirmed. Disconnect the app in ChatGPT settings."
            )
        return
    if sys.argv[1:]:
        raise PlanError(
            "Use --disconnect to sign out or run without arguments to connect."
        )
    print("Optional AI drafts can use your ChatGPT plan or credits.")
    print(
        "Any signed-in Karaoke Club host can request a draft. Review access before sharing a phone."
    )
    if (
        input("Continue with ChatGPT? Type yes to open your browser. ")
        .strip()
        .lower()
        != "yes"
    ):
        return
    connect()
    print("Using ChatGPT plan. Open Backstage on your host phone.")
    print("Manage usage at " + USAGE)


if __name__ == "__main__":
    try:
        main()
    except PlanError as exc:
        sys.exit(str(exc))
    except (KeyboardInterrupt, EOFError):
        sys.exit("Canceled.")
    except (
        OSError,
        ValueError,
        ImportError,
        KeyError,
        AttributeError,
        TypeError,
        requests.RequestException,
    ):
        sys.exit(
            "Could not connect. Check your computer’s connection and try again. No credentials are printed."
        )
