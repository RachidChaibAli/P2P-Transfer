# Deployment

Production runs on one AWS EC2 instance in `eu-north-1` with Docker Compose. On every push to `master`, GitHub Actions gets short-lived AWS credentials through OIDC, pushes the images to Amazon ECR and deploys through AWS Systems Manager (SSM). No AWS key or SSH key is stored anywhere, and the server has no SSH port open.

```
push to master ──► CI: lint, tests, build ──► OIDC: temporary AWS role ──► images to ECR ──► SSM command on EC2: compose pull + up ──► smoke test /health
```

The stack has three containers:

- `frontend` runs nginx. It serves the static bundle, terminates HTTPS, and proxies `/ws` (signaling) and `/health` to the backend.
- `certbot` obtains the Let's Encrypt certificate for the domain (HTTP-01 challenge, answered by nginx on port 80) and renews it when it is within 30 days of expiry. It checks twice a day, and every 15 minutes after a failure. nginx picks up a new certificate within a minute and reloads without downtime. Until the first certificate exists, nginx serves a self-signed one.
- `backend` runs the FastAPI signaling server. It is not published on the host and keeps all state in memory, so run exactly one instance.

File data never passes through the server. A small instance is enough.

## Why it needs HTTPS and what "direct only" means

- **HTTPS is mandatory.** The client only connects to `wss://<host>/ws`, and WebRTC, the File System Access API and the clipboard need a secure context. certbot obtains and renews a free Let's Encrypt certificate that every browser trusts. You do nothing beyond pointing the domain at the server.
- **Direct P2P only.** There is no TURN relay. Two browsers connect only if their networks allow a direct route discovered through STUN. Expect failures between some networks (symmetric NAT, many mobile carriers, strict corporate firewalls). The app then reports that no direct connection is possible. Test with devices on different networks to see where it works.
- **Ports.** The server needs inbound TCP 80 (certificate challenge and redirect), and TCP 443 (HTTPS). WebRTC traffic flows between the browsers and never reaches the server.

## One-time setup

The resources below were created once, in the console or with the AWS CLI, in region `eu-north-1` (account `239539420822`). Every resource has the tag `app=rialtosend`.

### 1. GitHub OIDC identity provider

IAM → Identity providers: provider URL `https://token.actions.githubusercontent.com`, audience `sts.amazonaws.com`. It lets GitHub Actions exchange its signed job token for temporary AWS credentials. On a free-plan account the console asks for advanced features; the CLI works:

```bash
aws iam create-open-id-connect-provider \
  --url https://token.actions.githubusercontent.com --client-id-list sts.amazonaws.com
```

### 2. ECR repositories

`rialtosend/backend` and `rialtosend/frontend`: mutable tags (`latest` is rewritten on each deployment), AES-256 encryption, and a lifecycle rule that expires images once there are more than 10. Basic scan on push is enabled at registry level. The workflow builds with `provenance: false` so attestation manifests do not count as images.

### 3. Instance role `rialtosend-ec2`

Trusted by `ec2.amazonaws.com`, with the managed policies `AmazonSSMManagedInstanceCore` (the SSM agent) and `AmazonEC2ContainerRegistryPullOnly` (pull images). Its instance profile has the same name.

### 4. Security group `rialtosend-web`

Inbound TCP 80 (Let's Encrypt HTTP-01 challenge and redirect) and TCP 443 (HTTPS and signaling) from `0.0.0.0/0`. No port 22: the SSM agent connects out to AWS. Outbound is open (ECR, SSM, Let's Encrypt, Ubuntu packages). WebRTC traffic flows between the browsers and never reaches the server. The default network ACL is left as is.

### 5. EC2 instance

- Ubuntu Server 24.04 LTS (x86_64), `t3.micro`, no key pair, security group `rialtosend-web`, instance profile `rialtosend-ec2`.
- 8 GiB gp3 root volume, encrypted (EBS encryption by default is enabled for the account).
- Credit specification **Standard** (never billed for CPU bursts), IMDSv2 required with hop limit 1 (containers cannot read the instance credentials), termination protection on.
- User data: the contents of [`deploy/ec2-bootstrap.sh`](../deploy/ec2-bootstrap.sh). On the first boot it installs Docker, the Compose plugin and `amazon-ecr-credential-helper` (Docker pulls from ECR with the instance role), adds 1 GiB of swap and creates `/opt/rialtosend`. Its output is in `/var/log/cloud-init-output.log`.

Then allocate an **Elastic IP** and associate it with the instance, so the address survives stops and restarts.

### 6. DNS (Cloudflare)

The domain `rialtosend.com` is registered at Cloudflare, which also serves its DNS. Create an **A record** `@` pointing at the Elastic IP with proxy status **DNS only** (grey cloud): the server terminates TLS itself and certbot needs to reach it directly. Remove any other A or AAAA record for the same name. Check with `dig +short rialtosend.com`.

### 7. Deploy role `rialtosend-github-deploy`

- Trust policy: [`deploy/iam/github-deploy-trust.json`](../deploy/iam/github-deploy-trust.json). Only jobs of `RachidChaibAli/RialtoSend` that run in the `production` environment can assume it. GitHub puts the owner and repository IDs in the token subject (`repo:RachidChaibAli@214117986/RialtoSend@1366191491:environment:production`), so a renamed or re-created repository with the same name does not match. If the role is denied, CloudTrail (`AssumeRoleWithWebIdentity` events, `userIdentity.userName`) shows the subject GitHub sent.
- Inline policy `rialtosend-deploy`: [`deploy/iam/github-deploy-permissions.json`](../deploy/iam/github-deploy-permissions.json). It allows pushing to `rialtosend/*`, running `AWS-RunShellScript` through SSM on instances tagged `app=rialtosend`, and reading the command result. Nothing else.

These two files are the reference copy of what is configured in IAM: change them together with the role.

### 8. GitHub environment `production`

**Settings → Environments → `production`**:

- Deployment branches: selected branches, `master` only. This is what limits the deploy role to `master`, because a job token that uses an environment does not carry the branch.
- Optionally, add yourself as a required reviewer to approve each deployment.

Environment **variables** (none of these values is secret):

| Variable | Value |
|---|---|
| `AWS_ROLE_ARN` | `arn:aws:iam::239539420822:role/rialtosend-github-deploy` |
| `EC2_INSTANCE_ID` | The instance ID, for example `i-008f4bd7b798fe980` |
| `SITE_ADDRESS` | `rialtosend.com` |
| `LETSENCRYPT_EMAIL` | Optional. Contact address registered with Let's Encrypt |
| `LOG_LEVEL` | Optional, defaults to `INFO` |

No secrets are needed.

## Everyday flow

- **Pull requests** run lint, type checks, unit tests, the bundle build and the no-TURN check.
- **A push to `master`** additionally builds both images and pushes them to ECR tagged `sha-<commit>` and `latest`. The deploy job then sends one SSM command that writes `/opt/rialtosend/compose.yml` (from `deploy/compose.prod.yml`) and `.env`, pulls and starts that exact commit, waits for the command to finish and prints its output, and calls `https://rialtosend.com/health` until it answers.
- **Rollback:** re-run the deploy job of an earlier successful workflow run. It deploys that run's `sha-<commit>` images, as long as the lifecycle rule has not expired them (the last 10 are kept).
- **Replacing the instance:** launch the new one with the same settings and tag, move the Elastic IP to it, and update `EC2_INSTANCE_ID`. The deploy role needs no change because it matches the tag.
- **Dependency updates:** Dependabot opens grouped weekly pull requests for Actions, npm, uv and the base images.

## On the server

Open a shell without SSH (needs the [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html) for the AWS CLI, or use **EC2 → Connect → Session Manager** in the console):

```bash
aws ssm start-session --target <instance-id> --region eu-north-1
sudo -i
cd /opt/rialtosend
docker compose ps
docker compose logs -f backend     # pairing and errors
docker compose logs -f frontend    # nginx access log and certificate reloads ("tls:" lines)
docker compose logs -f certbot     # certificate issuance and renewal
```

Deployments run as root, so the stack and the Docker configuration belong to root. Certificates live in the `letsencrypt` volume. Keep it: deleting it forces a re-issue, and Let's Encrypt rate-limits those.

## Running locally

```bash
docker compose up -d --build
curl -k https://localhost/health
```

Locally there is no certbot: nginx serves a self-signed certificate generated when the container starts, so the browser shows a warning that has to be accepted once. Debug logging in the browser: run `localStorage.setItem('p2p_debug', '1')` and reload.

## Configuration reference

| Variable | Default | Used by | Purpose |
|---|---|---|---|
| `SITE_ADDRESS` | set by CI | certbot (production) | Public domain the Let's Encrypt certificate is issued for |
| `LETSENCRYPT_EMAIL` | empty | certbot (production) | Optional contact address for the ACME account |
| `LOG_LEVEL` | `INFO` | backend | `DEBUG` logs every relayed signaling message |
| `REGISTRY`, `IMAGE_TAG` | written by CI | `compose.prod.yml` | Which images to run (ECR registry and `sha-<commit>` tag) |
