"""Exercise the disposable Keycloak realm and history after recreating the dashboard."""
import html
import http.cookiejar
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request

BASE = "http://localhost:8080"
ISSUER = "http://localhost:8081/realms/lens/"


class LocalRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not newurl.startswith((BASE + "/", ISSUER)):
            raise RuntimeError("Unexpected redirect outside the lab")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


# Match browser cookie treatment of loopback in this isolated test client only.
policy = http.cookiejar.DefaultCookiePolicy(secure_protocols=("http", "https"))
cookies = http.cookiejar.CookieJar(policy)
client = urllib.request.build_opener(
    urllib.request.ProxyHandler({}), LocalRedirects(), urllib.request.HTTPCookieProcessor(cookies)
)
for path in ("/api/status", "/callback?code=invalid&state=invalid"):
    try:
        client.open(BASE + path, timeout=10)
    except urllib.error.HTTPError as exc:
        if exc.code != 401:
            raise
    else:
        raise RuntimeError("Expected authentication failure")

page = client.open(BASE + "/", timeout=15).read().decode()
match = re.search(r'id="kc-form-login"[^>]*action="([^"]+)"', page)
if not match:
    raise RuntimeError("Missing Keycloak sign-in form")
target = html.unescape(match.group(1))
if not target.startswith(ISSUER):
    raise RuntimeError("Unexpected sign-in target")
with open("lab/lens-realm.json", encoding="utf-8") as realm:
    user = json.load(realm)["users"][0]
form = urllib.parse.urlencode({
    "username": user["username"], "password": user["credentials"][0]["value"]
}).encode()
with client.open(target, data=form, timeout=20) as result:
    if result.url != BASE + "/" or b"<title>BTP Incident Lens" not in result.read():
        raise RuntimeError("Login did not reach the dashboard")
if not json.load(client.open(BASE + "/api/status", timeout=10))["sso"]:
    raise RuntimeError("SSO was not enabled")
case_id = os.environ["LENS_CASE_ID"]
case = json.load(client.open(BASE + "/api/cases/" + case_id, timeout=10))
if case["id"] != case_id:
    raise RuntimeError("Missing saved drill")
print("PASS anonymous rejection, Keycloak login and saved drill retrieval")
