PROJECT REQUIREMENTS & FUNCTIONAL SCOPE DOCUMENT
Voice-Enabled Fresh Fruit Platform
Target Region: Romania | Core Function: Voice Search, Agricultural Matching & Automated SMS Dispatch

1. Executive Summary & Core Concept
This document outlines the detailed requirements for a specialized digital matching and dispatch platform
designed for local agricultural producers and fruit buyers in Romania. The primary objective is to create a
frictionless, zero-friction directory and order-dispatch system that connects prospective buyers directly with
local fruit farmers.
Key Value Proposition:
To eliminate onboarding friction, neither buyers nor producers require account creation or login
authentication. 
Buyers simply search or speak their voice requirements directly into the web application. The
platform automatically converts spoken language into structured search parameters, queries the database,
and dispatches an instant SMS notification directly to eligible local farmers.

2. Core System Features & User Roles
User Roles & Authentication Logic
• Buyers (Public Users): No login or registration required. Access to full directory search and voice-query
feature directly on the website.
• Producers / Farmers: No portal login required for basic operations. Profiles, rates, and products are
maintained via an administrative directory or simple submission.
• Platform Administrator: Authorized access to manage database records, edit producer information, set
product catalogs, and review SMS transmission logs.
Database & Producer Directory
The core database will store fresh fruit producer profiles containing:
 Producer Name / Business Name & Contact Details (Mobile Phone Number).
 Geographic Location / Region / Coverage Area within Romania.
 Fruit Offerings Catalog (e.g., Apples/Mere, Plums/Prune, Bananas, Berries, etc.).
 Unit Rates (Pricing per kg or standard unit).
3. End-to-End Technical Workflow
Step Module Functional Description
Step 1 Directory Search / Voice Capture Buyer navigates to the web app.

Option to browse text catalog
OR record a voice message
(e.g., 'Am nevoie de 10 kg de
banane în Timișoara').
Step 2 Speech-to-Text (STT) Browser captures audio via
MediaRecorder API and passes
it to an AI STT engine fine-tuned
for Romanian spoken language.
Step 3 NLP Data Extraction Natural Language Processor
extracts structured variables
from raw text: Product
('Bananas'), Quantity ('10 kg'),
and Location ('Timișoara').
Step 4 Database Search & Match System queries PostgreSQL
database for active producers
matching the product and
geographic location.
Step 5 Automated SMS Dispatch SMS Gateway (Twilio/Infobip)
sends an immediate SMS
notification containing the
request details directly to the
matched farmer's mobile phone.

4. Recommended Architecture & Tech Stack
To ensure low latency, reliable speech processing, and high deliverability in Romania, the following
architecture is recommended:
Layer Technology Option Selection Justification
Frontend React / Next.js Mobile-responsive web interface
with native HTML5 audio stream
recording support.

Backend API Node.js (Express) or Python

(FastAPI)

Asynchronous handling of audio
file uploads and external API
integrations.

Database PostgreSQL (+ PostGIS) Relational storage for producer
catalogs with spatial mapping for
regional searches.

Speech-to-Text OpenAI Whisper API / Google

Cloud STT

Industry-leading accuracy for
Romanian accents, numbers,

and unit detection.

SMS Gateway Twilio / Infobip High delivery rates in Romania,
supporting local carrier routing
and templates.

5. Key Operational & Security Safeguards
• Spam Protection & Cost Control: Because there is no buyer login required, public endpoints can be
abused to trigger excessive automated SMS sends. Implementing CAPTCHA and Rate Limiting (e.g., max
3 voice dispatches per IP per hour) is critical to protect API and SMS budgets.
• Romanian Language Fine-Tuning: The Speech-to-Text parser must accurately handle Romanian
number wordings, agricultural weight terminology ('kilograme', 'kg', 'ladă'), and diacritics in city names (e.g.,
Timișoara, Brașov).
• Buyer Return Contact Info: To allow the farmer to fulfill the order, the system must either instruct the
buyer to state their contact phone number in the voice message or provide a quick optional phone number
field before triggering the SMS.
• Data Management Interface: Even without producer logins, an intuitive Admin Portal will be required for
platform managers to easily upload, edit, or remove producer listings, prices, and phone numbers.

