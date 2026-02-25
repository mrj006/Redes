# Sprint Plan — IC7602 Proyecto Opcional
**Due Date:** Friday, March 13, 2026 @ 11:59 PM  
**Review:** Sunday, March 15, 2026 (virtual)  
**Team Size:** Up to 5 people

---

## 🗂️ Sprint Overview

| Sprint | Dates | Focus |
|--------|-------|-------|
| Sprint 1 | Feb 24 – Mar 2 | Setup, infrastructure scaffolding, Apache servers |
| Sprint 2 | Mar 3 – Mar 9 | Router, Ingress Controller, FreePBX/Asterisk |
| Sprint 3 | Mar 10 – Mar 13 | Integration, testing, documentation, final delivery |

---

## 🏃 Sprint 1 — Feb 24 to Mar 2
**Goal:** Project skeleton is running, namespaces exist, Apache servers are deployed and accessible.

### User Stories

#### SETUP-01 — Repository & Project Board Setup
**As a** team member,  
**I want** a GitHub repository with a project board configured,  
**so that** all tasks are tracked and the professor can be invited.

**Acceptance Criteria:**
- [ ] GitHub repo created and all team members + professor invited
- [ ] GitHub Projects board created with columns: Backlog, In Progress, In Review, Done
- [ ] All user stories added as issues
- [ ] `main` and `develop` branches established

---

#### SETUP-02 — Local Kubernetes Environment
**As a** developer,  
**I want** a working local Kubernetes cluster,  
**so that** I can deploy and test all services locally.

**Acceptance Criteria:**
- [ ] Docker Desktop installed with Kubernetes enabled (or Minikube/Kind)
- [ ] `kubectl` is configured and `kubectl get nodes` returns a Ready node
- [ ] Helm is installed and `helm version` returns successfully
- [ ] Setup instructions documented in `docs/setup.md`

---

#### INFRA-01 — Helm Chart Scaffolding
**As a** developer,  
**I want** a Helm chart structure created for the entire project,  
**so that** all Kubernetes resources can be provisioned automatically.

**Acceptance Criteria:**
- [ ] A top-level Helm chart (or umbrella chart) exists
- [ ] `helm install` runs without errors (even if resources are minimal)
- [ ] `values.yaml` contains configurable values for image names, ports, replica counts
- [ ] Chart structure follows Helm best practices (`templates/`, `charts/`, `values.yaml`)

---

#### INFRA-02 — Namespace Creation via Helm
**As a** developer,  
**I want** the `publico` and `privado` namespaces created automatically by Helm,  
**so that** all resources are correctly isolated.

**Acceptance Criteria:**
- [ ] Helm chart creates a `publico` namespace
- [ ] Helm chart creates a `privado` namespace
- [ ] `kubectl get namespaces` shows both after `helm install`
- [ ] No manual `kubectl apply` is needed for namespace creation

---

#### APACHE-01 — Apache1 Deployment
**As a** user,  
**I want** an Apache server deployed in the `privado` namespace that responds with "Hola Apache1",  
**so that** the first web service is functional.

**Acceptance Criteria:**
- [ ] Deployment with 1 replica in `privado` namespace
- [ ] Service of type `ClusterIP` created
- [ ] Accessing the pod returns the HTML page with "Hola Apache1"
- [ ] Deployed via Helm (no manual `kubectl apply`)
- [ ] Verified with `kubectl port-forward` + `curl`

---

#### APACHE-02 — Apache2 Deployment
**As a** user,  
**I want** a second Apache server deployed in the `privado` namespace that responds with "Hola Apache2",  
**so that** the second web service is functional.

**Acceptance Criteria:**
- [ ] Deployment with 1 replica in `privado` namespace
- [ ] Service of type `ClusterIP` created
- [ ] Accessing the pod returns the HTML page with "Hola Apache2"
- [ ] Deployed via Helm (no manual `kubectl apply`)
- [ ] Verified with `kubectl port-forward` + `curl`

---

#### DOC-01 — Architecture Diagram
**As a** reader of the documentation,  
**I want** a clear architecture diagram,  
**so that** I can understand how all components relate to each other.

**Acceptance Criteria:**
- [ ] Diagram reflects the architecture from the project spec (Host → Router → Namespaces)
- [ ] Saved as an image and embedded in the main `README.md`
- [ ] Created in any diagramming tool (draw.io, Excalidraw, Mermaid, etc.)

---

## 🏃 Sprint 2 — Mar 3 to Mar 9
**Goal:** Router, Ingress Controller, and FreePBX/Asterisk are deployed and functional.

### User Stories

#### ROUTER-01 — Router Docker Image
**As a** developer,  
**I want** a custom Docker image for the Router component,  
**so that** it can forward traffic to the correct services using iptables.

**Acceptance Criteria:**
- [ ] Dockerfile created (Ubuntu base recommended)
- [ ] iptables rules configured as an entrypoint/init script
- [ ] Image builds successfully with `docker build`
- [ ] Image pushed to a registry (Docker Hub, GHCR, etc.) or available locally

---

#### ROUTER-02 — Router Deployment via Helm
**As a** user,  
**I want** the Router deployed in the `publico` namespace via Helm,  
**so that** traffic forwarding is automated.

**Acceptance Criteria:**
- [ ] Deployment with 1 replica in `publico` namespace
- [ ] Service of type `NodePort` created
- [ ] TCP/5601 → Asterisk (TCP and UDP)
- [ ] TCP/8080 → Apache1
- [ ] TCP/8081 → Apache2
- [ ] TCP/80 → Ingress Controller
- [ ] All rules verified with `telnet` or `curl`

---

#### INGRESS-01 — Ingress Controller Deployment
**As a** user,  
**I want** an Nginx-based Ingress Controller deployed in the `publico` namespace,  
**so that** HTTP requests are routed to the correct Apache server by URI path.

**Acceptance Criteria:**
- [ ] Deployment with 1 replica in `publico` namespace
- [ ] Service of type `NodePort` created
- [ ] `http://127.0.0.1:80/Apache1` routes to Apache1 and shows "Hola Apache1"
- [ ] `http://127.0.0.1:80/Apache2` routes to Apache2 and shows "Hola Apache2"
- [ ] Deployed via Helm
- [ ] Verified in a browser and with `curl`

---

#### ASTERISK-01 — FreePBX/Asterisk Docker Image
**As a** developer,  
**I want** a Docker image with FreePBX/Asterisk installed,  
**so that** it can be deployed in Kubernetes.

**Acceptance Criteria:**
- [ ] Dockerfile (or pre-built image) with Asterisk + FreePBX
- [ ] SIP port 5060 (TCP/UDP) exposed
- [ ] Image builds or is pulled successfully
- [ ] Container starts without errors

---

#### ASTERISK-02 — Asterisk Deployment via Helm
**As a** developer,  
**I want** Asterisk deployed in the `privado` namespace via Helm,  
**so that** it is reachable from the Router.

**Acceptance Criteria:**
- [ ] Deployment with 1 replica in `privado` namespace
- [ ] Service of type `ClusterIP` created
- [ ] Asterisk pod is Running and logs show no fatal errors
- [ ] Deployed via Helm (no manual steps)

---

#### ASTERISK-03 — SIP Extensions Configuration
**As a** user,  
**I want** at least two SIP extensions created in FreePBX,  
**so that** I can register SIP clients and make test calls.

**Acceptance Criteria:**
- [ ] At least 2 SIP extensions created (e.g., 1001, 1002)
- [ ] Extensions accessible from FreePBX admin UI
- [ ] Configuration is reproducible (scripted or documented step-by-step)

---

#### ASTERISK-04 — SIP Call Test with Zoiper
**As a** user,  
**I want** to register two SIP clients and make a call between them,  
**so that** Asterisk functionality is verified end-to-end.

**Acceptance Criteria:**
- [ ] Two Zoiper (or equivalent) clients registered to the two SIP extensions
- [ ] Successful call made between the two extensions
- [ ] Screenshot or screen recording captured as proof

---

## 🏃 Sprint 3 — Mar 10 to Mar 13
**Goal:** Full integration, all tests pass, documentation is complete, project is delivered.

### User Stories

#### TEST-01 — End-to-End HTTP Routing Test
**As a** tester,  
**I want** to verify the full HTTP path from host to Apache servers,  
**so that** I can confirm the Router and Ingress Controller work together.

**Acceptance Criteria:**
- [ ] `curl http://127.0.0.1:8080` reaches Apache1 and shows "Hola Apache1"
- [ ] `curl http://127.0.0.1:8081` reaches Apache2 and shows "Hola Apache2"
- [ ] `curl http://127.0.0.1:80/Apache1` reaches Apache1 via Ingress
- [ ] `curl http://127.0.0.1:80/Apache2` reaches Apache2 via Ingress
- [ ] Steps documented with output screenshots in `docs/tests.md`

---

#### TEST-02 — Transport Layer Connectivity Test
**As a** tester,  
**I want** to verify TCP connectivity to the Router ports,  
**so that** layer 3/4 routing is confirmed.

**Acceptance Criteria:**
- [ ] `telnet 127.0.0.1 8080` connects successfully
- [ ] `telnet 127.0.0.1 8081` connects successfully
- [ ] `telnet 127.0.0.1 5601` connects successfully (TCP)
- [ ] Results documented with screenshots in `docs/tests.md`

---

#### TEST-03 — Full Helm Install on Clean Cluster
**As a** reviewer,  
**I want** to run `helm install` on a clean cluster and have everything work,  
**so that** the project is truly automated.

**Acceptance Criteria:**
- [ ] All namespaces, deployments, and services are created by a single `helm install` command
- [ ] No manual steps required after `helm install`
- [ ] Tested on at least one team member's machine from scratch
- [ ] Command documented in `README.md`

---

#### DOC-02 — Final Documentation
**As a** reader,  
**I want** complete project documentation written in Markdown,  
**so that** someone with basic computing knowledge can run and test the project.

**Acceptance Criteria:**
- [ ] `README.md` with step-by-step execution instructions
- [ ] `docs/architecture.md` with diagram and component descriptions
- [ ] `docs/tests.md` with all test cases and how to reproduce them
- [ ] `docs/conclusions.md` with at least 10 recommendations and 10 conclusions
- [ ] All components covered (Apache, Router, Ingress, Asterisk)
- [ ] Code snippets, screenshots, and/or diagrams included

---

#### DELIVERY-01 — Final Packaging and Submission
**As a** student,  
**I want** the project packaged and submitted before the deadline,  
**so that** it is accepted for review on March 15.

**Acceptance Criteria:**
- [ ] Project compressed as `tar.gz`
- [ ] Submission email sent with the `tar.gz` attachment and GitHub repo link
- [ ] Email follows the course program guidelines
- [ ] Sent before March 13, 2026 @ 11:59 PM
- [ ] All team members listed in the email

---

## 📊 Issue Labels (suggested)

| Label | Color | Description |
|-------|-------|-------------|
| `setup` | gray | Environment and repo setup |
| `infrastructure` | blue | Helm, Kubernetes, namespaces |
| `feature` | green | Core service implementations |
| `testing` | yellow | Test cases and verification |
| `documentation` | purple | Docs and diagrams |
| `delivery` | red | Submission tasks |
| `sprint-1` | light blue | Sprint 1 scope |
| `sprint-2` | orange | Sprint 2 scope |
| `sprint-3` | pink | Sprint 3 scope |
