# Scanning a Deployed Environment

Everything in this file touches a running system. Before any of it: written authorization, an explicit target list (hosts, clusters, namespaces), the environment name (dev/stage; production only if the user scopes it in), an agreed time window and rate limit, and a named contact if something degrades. Ask before the first active command.

Tool flags change between releases. The commands below show the shape; check `--help` on the installed version before relying on a flag. The scripts in this skill do not wrap these tools.

## 1. Perimeter: what is reachable, and is the transport sound

Goal: an inventory of everything exposed, compared against what is supposed to be exposed.

Build the expected list from the inside first, then confirm from the outside:

```bash
kubectl get ingress,svc -A -o wide          # Ingress hosts, LoadBalancer and NodePort services
kubectl get gateway,httproute -A 2>/dev/null
```

Add DNS records for the environment's zones and any cloud load balancers or public IPs not managed by the cluster.

For each expected host and port, from outside the network:

- Open ports match the expected list. Port scanning (`nmap -Pn -p- <host>`) only on addresses the user owns and has listed.
- TLS: protocol versions and ciphers (`testssl.sh <host>:443`, or `openssl s_client -connect <host>:443 -servername <host>`). Flag TLS below 1.2, weak ciphers, missing HSTS on public sites.
- Certificates: chain validates, names match, expiry more than 21 days out, not self-signed on public endpoints.

  ```bash
  echo | openssl s_client -connect "$H:443" -servername "$H" 2>/dev/null | openssl x509 -noout -enddate -subject -issuer
  ```

- HTTP redirects to HTTPS; no plaintext listener serving the app.
- Admin and ops surfaces are not reachable without authentication: `/admin`, `/metrics`, `/debug`, `/actuator`, API docs, dashboards (Grafana, Kubernetes dashboard, Argo, database consoles), the Kubernetes API server, and node ports such as kubelet.

Findings: anything reachable that is not on the expected list; anything on the list that answers without authentication when it should not; certificate close to expiry (operational, but an outage and a downgrade risk).

## 2. Images actually running

Scanning what the registry holds misses drift. Scan what the cluster runs:

```bash
kubectl get pods -A -o jsonpath='{range .items[*]}{range .spec.containers[*]}{.image}{"\n"}{end}{range .spec.initContainers[*]}{.image}{"\n"}{end}{end}' | sort -u
```

Then scan each with `scripts/trivy_scan.py --mode image --target <image>`, or let Trivy walk the cluster: `trivy k8s --report summary` (needs cluster read access and the network).

Also flag: images referenced by mutable tag instead of digest, images from registries outside the allowed list, and images whose build is older than the team's rebuild policy.

## 3. Cluster hardening

- CIS benchmark: `kube-bench run`, choosing the benchmark for the distribution and version (k3s, EKS, GKE, and others have their own profiles; the generic one produces false failures on managed and lightweight distributions). It must run on the nodes (as a Job or over SSH); results from a laptop are meaningless.
- Triage FAIL items against the distribution's own hardening guide before reporting; some controls are not applicable by design.

Pod-level check against the live specs, which is where manifests in git and reality diverge:

```bash
kubectl get pods -A -o json | jq -r '
  .items[] | . as $p | .spec.containers[] |
  select(
    (.securityContext.privileged == true) or
    (.securityContext.allowPrivilegeEscalation != false) or
    (.securityContext.runAsNonRoot != true and $p.spec.securityContext.runAsNonRoot != true) or
    (.securityContext.readOnlyRootFilesystem != true) or
    (.resources.limits == null)
  ) | "\($p.metadata.namespace)/\($p.metadata.name) \(.name)"'
```

Extend with: `hostNetwork`, `hostPID`, `hostPath` volumes, added capabilities, mounted service-account tokens where the pod does not call the API, pods in `default` namespace, namespaces without a default-deny NetworkPolicy, and Pod Security admission labels per namespace. RBAC: who can read secrets, `exec` into pods, or create pods cluster-wide (`kubectl auth can-i --list --as=<subject>`).

## 4. Authenticated API scan (OWASP ZAP)

An unauthenticated scan only tests the login page. The value is in scanning behind login with a test account.

- Drive ZAP from the API definition so it knows every endpoint: `zap-api-scan.py -t <openapi-url-or-file> -f openapi` in the official ZAP container (`zaproxy/zap-stable` on Docker Hub, `ghcr.io/zaproxy/zaproxy:stable` on GHCR), or an Automation Framework plan for more control.
- Authentication: a dedicated low-privilege test account. Supply the token through ZAP's auth-header environment variables or the plan's authentication section; never hard-code it in the plan file.
- Verify the scan stayed logged in: the report should show 2xx on protected endpoints, not a wall of 401s. A scan that silently lost its session is the most common false "clean".
- Active scan sends attack payloads and creates data. Exclude destructive endpoints (delete, payment, email/SMS senders, bulk operations) and logout. Run against stage with seeded data, never against shared data people depend on.
- ZAP finds injection, header, and configuration issues. It does not find broken authorization between users or tenants: that needs two identities and knowledge of who owns what, which is what `references/attack-scenarios.md` is for.

## 5. Mobile builds (MobSF)

Weekly, or per release candidate, on the built artifacts (APK/AAB, IPA), not on source alone.

- Run MobSF as a local container (`opensecurity/mobile-security-framework-mobsf`) and submit builds through its REST API (upload, scan, fetch JSON report). Keep it off the public network; uploaded builds contain the app's secrets and endpoints.
- Triage first: hardcoded keys and endpoints, `debuggable` or backup-enabled builds, cleartext traffic allowed, exported components without permission checks, missing certificate pinning where the threat model requires it, insecure local storage of tokens, WebView with JavaScript bridges to untrusted content.
- Any secret in a mobile binary is public. The finding is "this key must be treated as public and scoped accordingly", not "obfuscate it".
- Map findings to OWASP MASVS (`references/owasp-mapping.md`).

## Output

Record for every run: tool and version, target, time window, account used, and what was excluded and why. Feed findings into the same issue flow as code findings (`references/pipeline.md`), with the environment name in the issue so a stage-only misconfiguration is not mistaken for a production one.
