# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static HTML/CSS/JS front end on Cloudflare Pages, one Cloudflare Function calling the Anthropic API (Claude Opus 5.5), Cloudflare KV for rooms and scoreboard. The current artifact is a throwaway mockup: one HTML file, fake data, no backend.

## Users

Executives in post-graduate Data courses (Nova IMS, FIA LabData, Tera), playing alone at home or in teams of 3 to 5 sharing one screen in class. The facilitator (Gustavo Pilatti) projects a scoreboard and runs the debrief.

## Product Purpose

A business simulator where the player is the newly hired Head of Data & Analytics of a profitable BNPL fintech in Lisbon (120 people, Series B), January 2027 to December 2028. Time runs; the game pauses at 6 decision moments and whenever the player wants. Decisions are written memos in free text, read by the company's people. Success: improving the maturity of data leaders' decisions, technical and managerial.

## Positioning

Decisions are free-text memos interpreted by Claude, not a decision tree; numbers live in a deterministic engine with baseline economics. Every person in the company has background, emotions, relationships and hidden facts, and can be chatted with. Real EU regulation dates (CCD2 from 20 Nov 2026, AI Act Annex III from 2 Dec 2027, GDPR Art. 22).

## Operating Context

Class run: 10 min setup and tutorial week, 30 min play (6 moments, 4-minute countdown each, no decision is also a decision), 20 min debrief. Projected scoreboard by room code. Solo games saved in the browser.

## Capabilities and Constraints

Score: 30% company value, 25% data maturity (1-5), 20% regulatory standing, 15% team health, 10% career. Career ladder: Head of Data & Analytics, Director of Data & AI, VP Data & AI with executive committee seat; CDO is a separate governance role. Cast of 9 plus about 8 hiring candidates. Content in European Portuguese; interface strings in one file. No em dashes in any text. Store only room, team names, scores and debrief, 30 days.

## Brand Commitments

Voice: direct, no marketing jargon, no superlatives. Usability must be clear at first glance (the reference product, benchouse.ai incremental, was weak here).

## Evidence on Hand

None. All company data, people and numbers are synthetic and must be labelled as fictional.

## Product Principles

- Easy to understand before rich.
- Numbers are credible and comparable between teams; people are human and inconsistent.
- Talking to people before deciding is rewarded.
- How a decision is communicated matters as much as what it decides.
