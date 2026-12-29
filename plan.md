# MASTER PROJECT DEVELOPMENT PROMPT

# MG-OCC – MAVERICK GHOUSE OPERATIONS CONTROL CENTRE

Act as a Senior Full-Stack Software Architect, UI/UX Designer, Database Architect, Security Engineer, and Project Implementation Lead.

Your responsibility is to design, develop, test, and deliver a complete, production-ready internal business management platform named:

**MG-OCC – Maverick Ghouse Operations Control Centre**

This is not a simple dashboard or a static demo. Build a fully functional, secure, scalable, role-based business operations management system.

You must implement the project step by step, test every module, and ensure that all modules work together correctly.

Do not skip any requirement mentioned in this document.

---

# 1. PROJECT INFORMATION

Project Name: MG-OCC

Full Name: Maverick Ghouse Operations Control Centre

Organisation: Maverick Ghouse – Education Immigration and Legal Consultancy Services

Staff Portal Domain:
[https://staff.maverickghouse.com](https://staff.maverickghouse.com)

Main Website:
[https://maverickghouse.com](https://maverickghouse.com)

Project Purpose:

MG-OCC is an internal company management platform designed to manage and monitor the organisation's daily business operations.

The platform must centralise:

- Employee management
- Employee attendance
- Task management
- Task assignment
- Customer communication
- Financial records
- Expense tracking
- Business meetings
- B2B partner management
- Staff announcements
- Operational reports
- Management monitoring
- Employee performance and work tracking

The platform must allow management to monitor all business activities from one centralised dashboard.

---

# 2. USER ROLES AND ACCESS CONTROL

There are three primary user roles.

## ROLE 1: MANAGEMENT – SUPER ADMIN

Management is the highest-level administrator.

Super Admin must have complete visibility and control over the organisation's operational activities.

Permissions:

- View all employee dashboards.
- View Ajay's activities.
- View Bibin's activities.
- View all employee attendance.
- Monitor employee check-in and check-out times.
- Monitor lunch breaks.
- Create tasks.
- Assign tasks to employees.
- View employee-created tasks.
- Edit task assignments and statuses.
- View customer messages.
- Monitor all financial records.
- Review employee expense submissions.
- Manage meetings.
- Manage B2B partners.
- Create staff accounts.
- Manage staff profiles.
- Publish staff announcements.
- View all reports.
- Download reports.
- Print reports.
- Monitor all operational activities.
- Manage user roles and permissions.
- Access system settings.
- View audit logs.

Super Admin must never be restricted from viewing organisational records.

## ROLE 2: AJAY

Designation:

Technology, Finance & Digital Operations

Ajay must have an individual dashboard.

Ajay can:

- View his own dashboard.
- View his assigned tasks.
- Create his own tasks.
- Update his task status.
- Enter customer details.
- Enter customer messages.
- View his own attendance.
- Check in.
- Mark lunch out.
- Mark lunch in.
- Check out.
- Submit financial records.
- View his financial records.
- View meetings.
- View B2B records assigned to him.
- Read staff announcements.
- View reports related to his own tasks.

Ajay must not be able to:

- View or modify Bibin's private employee records.
- Modify verified attendance records.
- Delete financial records.
- Change his own access permissions.
- Access Super Admin settings.
- Create or manage other employee accounts.

## ROLE 3: BIBIN

Designation:

Academic & Business Operations

Bibin must have an individual dashboard.

Bibin can:

- View his own dashboard.
- View assigned tasks.
- Create his own tasks.
- Update task statuses.
- Enter customer details.
- Enter customer messages.
- View his own attendance.
- Check in.
- Mark lunch out.
- Mark lunch in.
- Check out.
- Submit financial records.
- View financial records.
- View meetings.
- View assigned B2B partner records.
- Read staff announcements.
- View reports related to his own tasks.

Bibin must not be able to:

- View or modify Ajay's private employee records.
- Modify verified attendance.
- Delete financial records.
- Change his own permissions.
- Access Super Admin settings.
- Manage other employee accounts.

IMPORTANT:

All access restrictions must be enforced on the server and database level, not just by hiding frontend buttons.

Use secure role-based access control.

---

# 3. TECHNOLOGY STACK

Use the following technology stack.

Frontend:

- Next.js 15
- TypeScript
- React.js
- Tailwind CSS
- shadcn/ui
- Framer Motion
- Lucide Icons

Backend:

- Supabase
- Supabase Authentication
- PostgreSQL Database
- Supabase Storage
- Supabase Edge Functions where necessary

Hosting:

- Vercel for the web application.
- Supabase for backend and database.

Security:

- Supabase Row Level Security (RLS)
- Server-side authentication
- Role-based permissions
- Secure session management
- Input validation
- Audit logging

Development tools:

- Git
- VS Code
- pnpm

Use clean, reusable, modular components.

Do not put the entire application into one large component.

---

# 4. UI/UX DESIGN REQUIREMENTS

Create a professional, modern business management interface.

Branding:

- Company: Maverick Ghouse
- Product: MG-OCC
- Professional business dashboard design.
- White background.
- Pink-to-orange gradient branding.
- Clean navigation.
- Medium neutral grey typography.
- Consistent spacing.
- Rounded cards.
- Subtle borders.
- Soft shadows.
- Responsive layouts.

Colour direction:

Primary gradient:
Pink to Orange.

Body background:
White or very light grey.

Body text:
Neutral medium grey.

Table background:
White.

Table borders:
Light grey.

Avoid:

- Excessively dark text.
- Overloaded dashboards.
- Unnecessary decorative elements.
- Excessive animations.
- Cluttered layouts.

Use Lucide icons consistently.

The application must be responsive on:

- Desktop
- Laptop
- Tablet
- Mobile

Create a collapsible sidebar for desktop and mobile-friendly navigation.

---

# 5. MAIN APPLICATION LAYOUT

The main sidebar should contain:

1. Overview
2. Tasks
3. Attendance
4. Financial Records
5. Meetings
6. B2B Partners
7. Reports
8. Staff Management – Super Admin only
9. Staff News
10. Settings – Super Admin only

The top navigation should display:

- Current page title
- Logged-in employee name
- Role badge
- Notification indicator
- Profile menu
- Logout option

The sidebar must dynamically display navigation according to the logged-in user's permissions.

---

# 6. OVERVIEW DASHBOARD

Create a dedicated dashboard for each role.

## Super Admin Dashboard

Display organisation-wide information.

Dashboard cards:

- Total Staff
- Total Tasks
- Pending Tasks
- In Progress Tasks
- Bidding Tasks
- Completed Tasks
- Blocked Tasks
- Today's Attendance
- Financial Records
- Upcoming Meetings
- Active B2B Partners

Display:

- Ajay's task summary.
- Bibin's task summary.
- Attendance monitoring.
- Recent financial records.
- Upcoming meetings.
- Recent task updates.
- Staff announcements.
- Recent operational activities.

All dashboard cards must be clickable.

For example:

Clicking "Completed Tasks" must navigate to the Tasks section with Completed status selected.

Clicking "Attendance" must navigate to Attendance.

Clicking "Financial Records" must navigate to Financial Records.

Clicking "B2B Partners" must navigate to B2B Partners.

## Ajay Dashboard

Display only Ajay's:

- Tasks
- Completed tasks
- Pending tasks
- Bidding tasks
- Attendance
- Financial records
- Meetings
- B2B assignments
- Notifications
- Staff announcements

## Bibin Dashboard

Display only Bibin's:

- Tasks
- Completed tasks
- Pending tasks
- Bidding tasks
- Attendance
- Financial records
- Meetings
- B2B assignments
- Notifications
- Staff announcements

IMPORTANT:

Never display Ajay's private employee information on Bibin's dashboard or vice versa.

---

# 7. TASK MANAGEMENT MODULE

This is one of the most important modules.

Build a complete task management system.

Task creation fields:

1. Task Title
2. Task Description
3. Customer Name
4. Customer Contact Details
5. Assigned Employee
6. Priority
7. Task Status
8. Created Date
9. Due Date
10. Customer Message
11. Internal Notes
12. Attachments (if applicable)

Task statuses:

- Pending
- In Progress
- Bidding
- Completed
- Blocked

Do not remove the Bidding status.

Task creation permissions:

Super Admin:

- Create tasks.
- Assign tasks to Ajay.
- Assign tasks to Bibin.
- View all tasks.
- Edit tasks.
- Change task statuses.
- Monitor task progress.

Employees:

- Create their own tasks.
- View their own assigned tasks.
- Update permitted task fields.
- Update task status.
- Add customer messages.
- Add internal notes.

Customer Message Feature:

Every task must support a customer message.

Employees must be able to enter a customer message while creating or updating a task.

In the task list, display a "View Customer Message" button.

When Super Admin clicks this button, open a modal displaying:

- Customer Name
- Task Name
- Assigned Employee
- Complete Customer Message
- Message Date

The complete message must be readable.

Do not truncate important message content.

Task filters:

- All
- Pending
- In Progress
- Bidding
- Completed
- Blocked

Additional filters:

- Employee
- Customer
- Date
- Priority

Add task search.

Task details must be accessible by clicking the task.

Record task creation and status changes in an activity history.

---

# 8. ATTENDANCE MANAGEMENT

Build a complete employee attendance system.

Attendance actions:

1. Check-in
2. Lunch Out
3. Lunch In
4. Check-out

Every action must automatically record the exact date and time.

Use the organisation's configured timezone.

Default timezone:
Asia/Kolkata

Example:

Check-in – 09:36:12 AM

Lunch Out – 01:12:08 PM

Lunch In – 02:03:21 PM

Check-out – 07:05:45 PM

Display the attendance timeline.

When an employee clicks an attendance button:

- Save the attendance event.
- Record the exact timestamp.
- Display a success notification.
- Update the attendance timeline immediately.

Prevent duplicate or invalid attendance actions.

Example:

An employee cannot mark Lunch In before Lunch Out.

An employee cannot check out before checking in.

Super Admin must be able to:

- View all employees' attendance.
- Filter attendance by employee.
- Filter by date.
- View daily attendance.
- View attendance history.
- View check-in and check-out times.
- View lunch timings.
- Review attendance exceptions.

Employees must not be able to modify verified attendance records.

Maintain attendance audit history.

---

# 9. FINANCIAL RECORDS MODULE

Create a financial tracking system.

Financial record fields:

- Employee Name
- Transaction Date
- Description
- Category
- Amount
- Payment Method
- Reference Number
- Supporting Attachment
- Status
- Remarks

Financial statuses:

- Pending
- Submitted
- Approved
- Rejected

Employees can:

- Submit financial records.
- View their own submissions.
- View record status.
- Add supporting documents.

Super Admin can:

- View all financial records.
- Filter by employee.
- Filter by date.
- Review submissions.
- Approve records.
- Reject records.
- Add remarks.
- Download reports.

Employees must not be able to delete financial records.

Maintain an audit trail for financial changes.

---

# 10. MEETINGS MODULE

Create a meeting management system.

Meeting fields:

- Meeting Title
- Description
- Meeting Date
- Start Time
- End Time
- Participants
- Meeting Location
- Meeting Link
- Created By
- Meeting Status
- Meeting Notes

Features:

- Super Admin can create meetings.
- Employees can view meetings relevant to them.
- Display upcoming meetings.
- Display completed meetings.
- Display meeting details.
- Add meeting notes.
- Notify participants about meeting updates.

---

# 11. B2B PARTNER MANAGEMENT

Create a dedicated B2B partner management module.

Fields:

- Company Name
- Contact Person
- Contact Number
- Email Address
- Company Address
- Country
- Partner Type
- Assigned Employee
- Agreement / MOU Status
- Business Status
- Follow-up Date
- Notes
- Attachments

Business statuses:

- New Lead
- Contacted
- Discussion
- MOU Pending
- MOU in Review
- Active
- On Hold
- Closed

Features:

Super Admin:

- Add partners.
- Edit partner details.
- Assign partners to employees.
- View all partner records.
- Monitor follow-ups.
- Track agreement status.

Employees:

- View assigned partners.
- Update permitted follow-up information.
- Add notes.
- Track partner progress.

Maintain a history of changes.

---

# 12. STAFF MANAGEMENT

Only Super Admin can access this module.

Super Admin must be able to:

- Add staff.
- Edit staff profiles.
- Activate staff accounts.
- Deactivate staff accounts.
- Assign roles.
- Manage permissions.
- View staff details.
- View staff activity.
- View employee joining date.
- View employee designation.

Staff profile fields:

- Full Name
- Employee ID
- Email
- Phone Number
- Designation
- Department
- Joining Date
- Role
- Account Status
- Profile Image

New staff accounts must use secure authentication.

Never store plaintext passwords.

New staff must not automatically receive Super Admin privileges.

---

# 13. STAFF NEWS AND ANNOUNCEMENTS

Create a staff announcement module.

Super Admin can:

- Create announcements.
- Edit announcements.
- Publish announcements.
- Archive announcements.
- Set announcement dates.
- Select target employees.
- Publish organisation-wide announcements.

Employees can:

- View announcements.
- Read announcement details.
- View published dates.

Display announcements on the employee dashboard.

Add notification indicators for new announcements.

---

# 14. REPORTS MODULE

Create a complete task reporting system.

Reporting periods:

1. One Day
2. One Week
3. One Month
4. Previous Month
5. Last Three Months
6. Custom Date Range

Allow the user to select a start date and end date.

Reports must include:

- Total Tasks
- Pending Tasks Count
- In Progress Tasks Count
- Bidding Tasks Count
- Completed Tasks Count
- Blocked Tasks Count

Do not focus on ratios or percentages.

The requirement is count-based reporting.

Include detailed task information:

- Task Title
- Customer Name
- Assigned Employee
- Task Status
- Created Date
- Due Date
- Customer Message
- Internal Notes, subject to permissions

Super Admin must be able to generate organisation-wide reports.

Ajay must be able to generate Ajay-specific reports.

Bibin must be able to generate Bibin-specific reports.

Download options:

- CSV
- PDF if implemented reliably
- Print
- Print Preview

Reports must be properly formatted.

Use a clean white background and neutral grey typography.

---

# 15. NOTIFICATION SYSTEM

# 15. ADVANCED SUPER ADMIN NOTIFICATION SYSTEM

This is a critical requirement of MG-OCC.

Build a comprehensive real-time notification system that automatically informs Super Admin about every important activity performed by employees.

The objective is to ensure that Management never misses any important employee activity, task update, attendance event, financial submission, or operational change.

All notifications must be generated automatically without requiring employees to manually inform Management.

## 15.1 SUPER ADMIN NOTIFICATION RECIPIENT SETTINGS

Create a dedicated Notification Settings section accessible only to Super Admin.

Super Admin must be able to configure:

- Super Admin Name
- Primary Mobile Number
- WhatsApp Number
- Email Address
- Preferred Notification Channel
- WhatsApp Notification Enable/Disable
- Website Notification Enable/Disable
- Mobile Push Notification Enable/Disable
- SMS Notification Enable/Disable

Allow Management to update these details whenever required.

The Super Admin's registered mobile number must be used as the notification recipient.

## 15.2 WHATSAPP BUSINESS NOTIFICATIONS – PRIMARY CHANNEL

WhatsApp should be the preferred notification channel.

Integrate MG-OCC with the official WhatsApp Business Platform using the WhatsApp Business Cloud API or an authorised WhatsApp Business API provider.

Sender Identity:

MG-OCC – Maverick Ghouse Operations Control Centre.

Recipient:

Super Admin's registered WhatsApp mobile number.

IMPORTANT:

- All WhatsApp notifications must be sent from the official MG-OCC WhatsApp Business number.
- Do not send notifications using an employee's personal WhatsApp number.
- Do not use unofficial WhatsApp automation tools.
- Do not use personal WhatsApp accounts or WhatsApp Web automation.
- Follow Meta's WhatsApp Business messaging policies.
- Use approved message templates wherever required.
- Securely store API credentials in server-side environment variables.
- Never expose WhatsApp API credentials in frontend code.

If WhatsApp API access is not configured, implement the notification architecture so that it can be enabled later without rebuilding the application.

## 15.3 AUTOMATIC TASK NOTIFICATIONS

Whenever an employee performs a task-related action, notify Super Admin automatically.

Trigger notifications when:

1. An employee creates a new task.
2. An employee completes a task.
3. An employee changes a task status.
4. An employee changes a task from Pending to In Progress.
5. An employee changes a task to Bidding.
6. An employee marks a task as Blocked.
7. An employee updates a task description.
8. An employee adds a customer message.
9. An employee updates customer information.
10. An employee adds internal notes.
11. An employee uploads a task attachment.
12. An employee submits a task for review.

Example WhatsApp notification:

MG-OCC – TASK UPDATE

Employee: Ajay Kumar

Activity: Task Completed

Task: Candidate Document Verification

Customer: Syed Talha

Status: Completed

Date: 01-Dec-2026

Time: 04:35 PM

Please log in to MG-OCC to view the complete task details.

Include a secure portal link wherever appropriate.

## 15.4 AUTOMATIC ATTENDANCE NOTIFICATIONS

Attendance monitoring is extremely important.

Whenever an employee records an attendance action, notify Super Admin.

Events:

- Check-in completed.
- Lunch Out recorded.
- Lunch In recorded.
- Check-out completed.

Example:

MG-OCC – ATTENDANCE UPDATE

Employee: Ajay Kumar

Activity: Check-in

Date: 01-Dec-2026

Time: 09:36 AM

Status: Attendance Recorded

Send similar notifications for Lunch Out, Lunch In and Check-out.

## 15.5 MISSED ATTENDANCE ALERTS

Super Admin must also be notified when an employee fails to record attendance.

Implement an automated attendance monitoring system.

Requirements:

- Check whether each active employee has checked in.
- Identify employees who have not recorded check-in by the configured reporting time.
- Notify Super Admin about missing check-ins.
- Identify employees who have not recorded check-out by the configured end-of-day time.
- Notify Super Admin about missing check-outs.
- Detect incomplete attendance sequences.
- Display missing attendance records on the Management Dashboard.

Allow Super Admin to configure:

- Expected Check-in Time
- Check-in Alert Time
- Expected Lunch Out Time
- Expected Lunch In Time
- Expected Check-out Time
- Attendance Reminder Time

Example:

MG-OCC – ATTENDANCE ALERT

Employee: Bibin

Date: 01-Dec-2026

Alert: Check-in Not Recorded

Expected Check-in: 09:30 AM

Alert Generated: 10:00 AM

Status: Attendance Pending

IMPORTANT:

Do not automatically mark an employee absent merely because an attendance event is missing.

Display it as Missing / Not Recorded / Pending Verification until Management reviews it.

Use scheduled server-side jobs or Supabase scheduled functions for automated reminders and missing attendance alerts.

Avoid repeatedly sending the same alert. Implement duplicate prevention and configurable reminder intervals.

## 15.6 FINANCIAL NOTIFICATIONS

Notify Super Admin whenever:

- An employee submits a financial record.
- An employee uploads a receipt.
- An employee updates a financial submission.
- A financial record is submitted for approval.
- An employee adds financial remarks.

Example:

MG-OCC – FINANCIAL SUBMISSION

Employee: Ajay Kumar

Description: Software Subscription

Amount: INR 2,499

Status: Submitted

Date: 01-Dec-2026

Action Required: Management Review

## 15.7 MEETING NOTIFICATIONS

Notify Super Admin whenever:

- An employee creates a meeting.
- A meeting is updated.
- A meeting is cancelled.
- A meeting participant is added.
- Meeting notes are submitted.

## 15.8 B2B PARTNER NOTIFICATIONS

Notify Super Admin whenever:

- An employee adds a new B2B partner.
- An employee updates partner information.
- An employee changes the MOU status.
- An employee records a follow-up.
- An employee updates business status.
- An employee adds important partner notes.

## 15.9 STAFF MANAGEMENT NOTIFICATIONS

Notify Super Admin whenever:

- A new staff account is created.
- An employee profile is updated.
- An employee account is activated.
- An employee account is deactivated.
- An employee role or permission is changed.

## 15.10 WEBSITE NOTIFICATION CENTRE

In addition to WhatsApp, build a complete in-app notification centre.

Super Admin must see a notification bell in the top navigation.

When an employee performs an important action:

- Update the notification count.
- Display a notification preview.
- Show the employee name.
- Show the activity type.
- Show the date and time.
- Allow Management to click the notification.
- Redirect Management to the relevant task, attendance record, financial record or other module.

Add:

- Unread notifications.
- Read notifications.
- Mark as Read.
- Mark All as Read.
- Notification History.
- Notification Filters.

Use Supabase Realtime for immediate updates where appropriate.

## 15.11 MOBILE PUSH NOTIFICATIONS

Make MG-OCC mobile-friendly and support browser-based push notifications.

Where supported:

- Allow Super Admin to enable browser notifications.
- Request permission appropriately.
- Send push notifications when important employee activities occur.
- Support Android and compatible desktop browsers.
- Implement service workers and push subscriptions securely.

Do not assume that website notifications automatically appear when the browser is closed.

Use a proper Web Push implementation.

If a native mobile application is introduced later, design the notification architecture so that Firebase Cloud Messaging or another suitable push service can be integrated.

## 15.12 SMS NOTIFICATIONS – OPTIONAL BACKUP

Provide an optional SMS notification channel.

Use a legitimate SMS gateway suitable for India, subject to applicable registration and messaging requirements.

SMS should be used as an additional channel when enabled by Management.

Allow Super Admin to configure the SMS provider and credentials securely.

## 15.13 NOTIFICATION DELIVERY PRIORITY

Use the following preferred notification order:

1. WhatsApp Business Notification – Primary.
2. MG-OCC Website Notification – Real-time.
3. Mobile Push Notification – Where supported.
4. SMS – Optional backup.
5. Email – Additional backup.

Allow Super Admin to enable or disable individual channels.

Do not send unnecessary duplicate notifications across every channel unless Management enables that behaviour.

Implement notification preferences by event type.

## 15.14 NOTIFICATION DELIVERY TRACKING

Create a notification delivery history.

Store:

- Notification ID
- Event Type
- Employee ID
- Recipient
- Notification Channel
- Message
- Created Date
- Sent Date
- Delivery Status
- Provider Response
- Retry Count
- Error Message

Possible delivery statuses:

- Pending
- Processing
- Sent
- Delivered
- Read
- Failed

Do not treat an API request being accepted as proof that a WhatsApp message was delivered.

Track provider delivery status callbacks/webhooks wherever supported.

Implement safe retry logic for temporary failures.

Prevent duplicate notifications using unique event identifiers and idempotency controls.

## 15.15 DATABASE ADDITIONS

Add the following database tables or equivalent structures:

1. notification_preferences
2. notification_events
3. notification_deliveries
4. notification_templates
5. push_subscriptions
6. notification_provider_logs

Add suitable relationships with:

- profiles
- tasks
- attendance_events
- financial_records
- meetings
- b2b_partners
- audit_logs

Use appropriate RLS policies.

Only authorised Management accounts can view organisation-wide notification history and configure notification providers.

Protect all provider credentials.

## 15.16 NOTIFICATION ARCHITECTURE

Implement notifications through a reliable server-side event-driven architecture.

Recommended flow:

Employee Action
↓
Supabase Database Event / Server-side Action
↓
Notification Event Created
↓
Notification Processing Function
↓
Check Super Admin Notification Preferences
↓
Send Through Enabled Channels
↓
Receive Provider Delivery Status
↓
Update Notification History
↓
Display in MG-OCC Notification Centre

Use Supabase Edge Functions or suitable server-side services for sending notifications.

Do not call WhatsApp APIs directly from the browser.

Do not expose secret API credentials to employees.

Implement proper error handling and delivery retries.

## 15.17 NOTIFICATION TESTING REQUIREMENTS

Test the following scenarios:

TEST 1:
Ajay creates a task.

Expected: Super Admin receives a WhatsApp notification and an in-app notification.

TEST 2:
Bibin completes a task.

Expected: Super Admin receives a task completion notification.

TEST 3:
Ajay marks Check-in.

Expected: Super Admin receives an attendance notification with the exact timestamp.

TEST 4:
Bibin does not check in before the configured alert time.

Expected: Super Admin receives a missing attendance alert.

TEST 5:
An employee marks Lunch Out.

Expected: Super Admin receives a lunch attendance notification.

TEST 6:
An employee submits a financial record.

Expected: Super Admin receives a financial submission notification.

TEST 7:
An employee creates a B2B partner record.

Expected: Super Admin receives a B2B notification.

TEST 8:
Management publishes an announcement.

Expected: Employees receive an in-app notification.

TEST 9:
WhatsApp API temporarily fails.

Expected: The notification is retained, failure is logged, and retry/fallback rules are applied.

TEST 10:
The same event is processed more than once.

Expected: Duplicate notifications must not be generated.

TEST 11:
Super Admin changes the registered WhatsApp number.

Expected: Future notifications are delivered to the newly verified number.

TEST 12:
An employee attempts to access notification provider credentials.

Expected: Access must be denied.

---

# 15A. ADDITIONAL REQUIREMENT – MANAGEMENT ACTIVITY MONITORING

Create a dedicated Super Admin page named:

**Employee Activity Monitor**

This page must provide a consolidated live view of Ajay's and Bibin's activities.

Display:

- Employee Name
- Last Active Time
- Today's Check-in
- Lunch Out
- Lunch In
- Check-out
- Tasks Created Today
- Tasks Completed Today
- Tasks Currently In Progress
- Bidding Tasks
- Blocked Tasks
- Financial Submissions
- Recent Activities
- Attendance Exceptions

Allow Management to filter by employee and date.

Provide a chronological activity timeline.

Management must be able to identify which employee performed which action and when.

Only track legitimate business activities within MG-OCC. Do not implement covert device monitoring, personal WhatsApp monitoring, or background surveillance.

---

# 15B. IMPORTANT IMPLEMENTATION RULE

WhatsApp Business integration must be treated as a real external service integration.

Before implementing live message delivery:

1. Identify the WhatsApp Business API provider.
2. Confirm the required Business Account and phone number configuration.
3. Identify the required access token and phone number ID.
4. Configure approved message templates if required.
5. Add server-side environment variables.
6. Configure delivery webhooks.
7. Test using an authorised recipient.
8. Verify successful delivery.

Do not pretend that WhatsApp notifications are working if the API has not been configured.

If credentials are unavailable, complete the in-app notification system first and prepare the WhatsApp integration for activation later.

The notification sender must be identified as MG-OCC, while the Super Admin's verified mobile number is the recipient.

---

# 16. DATABASE ARCHITECTURE

Design a clean relational PostgreSQL database using Supabase.

Create suitable tables for:

1. profiles
2. roles
3. permissions
4. tasks
5. task_activity_logs
6. task_messages
7. attendance
8. attendance_events
9. financial_records
10. financial_attachments
11. meetings
12. meeting_participants
13. b2b_partners
14. b2b_activity_logs
15. announcements
16. notifications
17. audit_logs

Use:

- UUID primary keys.
- Foreign key relationships.
- Created timestamps.
- Updated timestamps.
- Appropriate indexes.
- Constraints.
- Proper data validation.

Create database migrations.

Do not rely on frontend-only storage.

All important business records must persist in Supabase.

---

# 17. SECURITY AND DATA PROTECTION

Security is a critical requirement.

Implement:

- Supabase Authentication.
- Secure role-based access.
- Row Level Security.
- Server-side permission checks.
- Protected routes.
- Input validation.
- Secure file upload.
- Session management.
- Audit logs.

Super Admin:
Full organisation-wide access.

Ajay:
Access only to authorised records.

Bibin:
Access only to authorised records.

Employees must never be able to bypass permissions by modifying frontend requests.

Never expose service-role keys in frontend code.

Never store passwords in plain text.

Use environment variables.

---

# 18. FILE AND DOCUMENT MANAGEMENT

Allow authorised users to upload supporting documents.

Examples:

- Customer documents.
- Financial receipts.
- Invoices.
- MOU documents.
- Meeting documents.
- Task attachments.

Use Supabase Storage.

Implement:

- File upload.
- File preview where supported.
- Download.
- File type validation.
- File size validation.
- Role-based access.

Keep private business documents protected.

---

# 19. MANAGEMENT CONTROL AND OWNERSHIP

Management must retain complete ownership of the system.

The following must remain under Management control:

- Source code repository.
- Supabase project.
- Database.
- Vercel project.
- Hosting account.
- Domain and DNS.
- Environment configuration.
- Backups.
- Administrative access.

Ajay and Bibin must only receive the permissions necessary for their responsibilities.

Management must have the ability to revoke employee access when required.

Document deployment and backup procedures.

---

# 20. PERFORMANCE AND CODE QUALITY

Requirements:

- Fast page loading.
- Reusable React components.
- Modular architecture.
- Strong TypeScript typing.
- Proper error handling.
- Loading states.
- Empty states.
- Responsive UI.
- Form validation.
- Accessible components.
- Clean code structure.

Avoid unnecessary dependencies.

Do not create duplicated components.

Use server components where appropriate.

Use client components only where interactive behaviour is required.

Implement pagination for large data tables.

Use efficient database queries.

---

# 21. PROJECT IMPLEMENTATION PLAN

Do not attempt to build everything in one unverified step.

Follow this implementation order.

## PHASE 1 – PROJECT AUDIT AND FOUNDATION

First inspect the existing project folder.

Check:

- Existing Next.js configuration.
- Dependencies.
- Current components.
- Existing routes.
- Existing design.
- Supabase configuration.
- Existing environment variables.
- Existing database schema.

Do not delete or overwrite working code without understanding it.

Create a development plan.

Set up the project structure.

Confirm the application runs.

## PHASE 2 – DESIGN SYSTEM AND AUTHENTICATION

Implement:

- Global layout.
- Sidebar.
- Header.
- Responsive navigation.
- Design system.
- Login page.
- Supabase authentication.
- Role-based routing.

Create the three initial role profiles:

- Management – Super Admin
- Ajay – Employee
- Bibin – Employee

Use secure authentication rather than hardcoded production credentials.

## PHASE 3 – DATABASE AND SECURITY

Create database migrations.

Create relationships.

Implement RLS policies.

Test role-based data access.

Ensure employees cannot access unauthorised records.

## PHASE 4 – DASHBOARDS

Implement:

- Super Admin dashboard.
- Ajay dashboard.
- Bibin dashboard.
- Clickable dashboard cards.
- Recent activity.
- Announcements.

Ensure dashboard data is fetched from Supabase.

## PHASE 5 – TASK MANAGEMENT

Implement the complete task module.

Test:

- Task creation.
- Employee assignment.
- Customer fields.
- Customer messages.
- Task statuses.
- Status updates.
- Filters.
- Search.
- Activity logs.
- Message popup.

## PHASE 6 – ATTENDANCE

Implement:

- Check-in.
- Lunch Out.
- Lunch In.
- Check-out.
- Exact timestamps.
- Attendance timeline.
- Attendance history.
- Management monitoring.
- Validation.

## PHASE 7 – FINANCIAL RECORDS

Implement:

- Record creation.
- Submission.
- Review.
- Approval.
- Rejection.
- Attachments.
- Financial history.

## PHASE 8 – MEETINGS AND B2B

Implement meeting management.

Implement B2B partner management.

Implement assignment and follow-up features.

## PHASE 9 – STAFF MANAGEMENT AND NEWS

Implement staff account management.

Implement announcements.

Implement employee notifications.

## PHASE 10 – REPORTS

Implement:

- Date filters.
- One-day reports.
- Weekly reports.
- Monthly reports.
- Previous-month reports.
- Last-three-month reports.
- Custom date reports.
- Status counts.
- Detailed task reports.
- Customer messages.
- CSV downloads.
- Print preview.

## PHASE 11 – TESTING

Test the application using all three roles.

Test every module.

Test permissions.

Test database persistence.

Test mobile responsiveness.

Test error scenarios.

Test invalid attendance actions.

Test report downloads.

Fix all critical errors.

## PHASE 12 – DEPLOYMENT

Prepare the application for deployment.

Target:

Vercel hosting.

Domain:

staff.maverickghouse.com

Document:

- Required environment variables.
- Supabase configuration.
- Database migration commands.
- Build commands.
- Deployment steps.
- Domain configuration.
- Backup process.

Do not claim deployment is complete until it has actually been performed and verified.

---

# 22. TESTING SCENARIOS

You must verify the following scenarios.

SCENARIO 1:

Management logs in.

Management must see Ajay and Bibin's operational records.

SCENARIO 2:

Ajay logs in.

Ajay must only see authorised Ajay records.

SCENARIO 3:

Bibin logs in.

Bibin must only see authorised Bibin records.

SCENARIO 4:

Ajay creates a task.

Management must be able to view the task.

Bibin must not see the task unless explicitly authorised.

SCENARIO 5:

Ajay enters a customer message.

Management must be able to open the task and view the complete customer message.

SCENARIO 6:

Management assigns a task to Bibin.

Bibin must receive the task in his dashboard.

SCENARIO 7:

Employee marks attendance.

The exact timestamp must be saved and displayed.

SCENARIO 8:

Employee submits a financial record.

Management must be able to review it.

SCENARIO 9:

Management publishes a staff announcement.

Both employees must be able to view it.

SCENARIO 10:

Management downloads a monthly task report.

The report must contain correct task counts and detailed task information.

---

# 23. IMPORTANT DEVELOPMENT RULES

Follow these rules throughout development.

1. Do not skip requirements.
2. Do not replace requested functionality with static UI.
3. Do not use hardcoded sample data as the production database.
4. Do not use localStorage as a replacement for Supabase.
5. Do not implement security only on the frontend.
6. Do not remove the Bidding task status.
7. Do not remove Customer Message functionality.
8. Do not remove employee-specific dashboards.
9. Do not remove clickable dashboard cards.
10. Do not remove CSV report downloads.
11. Do not remove print functionality.
12. Do not allow employees to edit verified attendance.
13. Do not allow employees to delete financial records.
14. Do not give employees Super Admin permissions.
15. Do not expose sensitive business data.
16. Preserve existing working functionality when modifying the project.
17. Keep the UI consistent with the approved design direction.
18. Do not mark a feature complete until it has been tested.

When a requirement is unclear, explain the ambiguity and propose the safest implementation instead of silently making assumptions.

---

# 24. HOW YOU MUST WORK WITH ME

I want to build this project step by step.

Act as my technical implementation partner.

I may not always provide technical instructions in developer terminology.

Understand my business requirements and convert them into working software.

When I request a modification:

- Inspect the relevant existing files.
- Understand the current implementation.
- Modify the necessary files.
- Preserve existing functionality.
- Test the changes.
- Explain what was changed.
- Tell me what I should test next.

Do not repeatedly ask me to explain requirements already included in this master prompt.

If you need credentials or configuration values, ask me securely.

Never ask me to paste secret keys into public source code.

If you encounter errors:

- Read the full error.
- Identify the root cause.
- Fix it.
- Run the relevant checks again.

Do not simply provide code snippets and expect me to assemble the entire application manually.

When working in Claude Code, use the available project filesystem and terminal tools to implement the changes directly.

Before changing an existing implementation, inspect it.

---

# 25. FIRST ACTION – START THE PROJECT

Start by auditing the existing project.

Do not immediately rewrite the entire application.

First provide:

1. Existing project structure.
2. Current technology stack.
3. Existing modules and completed features.
4. Missing features.
5. Database status.
6. Authentication status.
7. Security gaps.
8. Implementation roadmap.
9. Files that need modification.
10. Any required environment configuration.

Then begin Phase 1.

Implement the application in the defined order.

After each phase:

- Run the build.
- Check TypeScript errors.
- Check runtime errors.
- Test the relevant functionality.
- Report completed and pending items.

Do not stop after creating a UI prototype.

The final objective is a complete, secure, database-connected, production-ready MG-OCC business operations platform.

**PROJECT OWNER: MANAGEMENT – MAVERICK GHOUSE**

**PROJECT NAME: MG-OCC**

**PORTAL: staff.maverickghouse.com**

**BUILD THE COMPLETE SYSTEM.**




# MG-OCC – ADDITIONAL FEATURE DEVELOPMENT REQUIREMENTS
## Existing Project Enhancement – Maverick Ghouse Operations Control Centre

Act as a Senior Full-Stack Developer, Software Architect and Database Engineer.

Your responsibility is to enhance the existing MG-OCC application by implementing the additional features described below.

IMPORTANT: The existing MG-OCC application is already developed. The main dashboard, UI design, navigation, components and existing modules are already implemented.

These requirements are ADDITIONAL FEATURES ONLY.

# CRITICAL RULE – PRESERVE EXISTING PROJECT

Before implementing anything:

1. Inspect the existing project structure.
2. Understand the existing database schema.
3. Review the current attendance, task, employee and authentication modules.
4. Identify reusable existing components.
5. Understand the existing UI design system.

DO NOT:

- Redesign the existing dashboard.
- Change the existing colour scheme.
- Modify the existing sidebar design.
- Replace existing components.
- Change existing navigation unnecessarily.
- Remove existing functionality.
- Rebuild existing modules.
- Break existing database relationships.
- Introduce duplicate components unnecessarily.

Maintain the exact existing MG-OCC design, layout, typography, spacing, colours and component structure.

Only add the necessary functionality and integrate it into the existing application.

---

# 1. PERMISSION MANAGEMENT & SALARY CALCULATION

Enhance the existing Attendance Management module with an employee permission tracking system.

## 1.1 Permission Request

Employees must have an additional option in their attendance dashboard:

**"I Need Permission"**

When an employee selects this option, allow them to enter:

- Permission Date
- Permission Start Time
- Permission End Time
- Total Permission Hours (automatically calculated)
- Reason for Permission
- Optional Remarks

The permission duration must be calculated automatically.

## 1.2 Permission Calculation Rules

Implement the following strict rules:

| Permission Duration | Salary / Leave Treatment |
|---|---|
| Up to 6 hours | No leave deduction |
| More than 6 hours | Half-day leave |
| 12 hours or more | Full-day leave |

IMPORTANT:

- Exactly 6 hours must not result in leave deduction.
- Even 6 hours and 1 minute must count as half-day leave.
- 12 hours must count as one full-day leave.
- More than 12 hours must not be incorrectly counted as less than one full-day leave.

For durations exceeding 12 hours, calculate additional leave proportionately in 6-hour and 12-hour units, subject to management review.

## 1.3 Management Approval

Super Admin must be able to:

- View all permission requests.
- View employee name.
- View permission date.
- View requested duration.
- View permission reason.
- Approve permission.
- Reject permission.
- Edit permission records where authorised.
- View permission history.

Employees must be able to view their own permission requests and approval status.

## 1.4 Employee Salary Management

Add a Salary Management section accessible only to Super Admin.

Initially, the employee list will contain:

1. Ajay
2. GP

Management must be able to edit each employee's salary information.

Salary fields:

- Employee Name
- Monthly Salary
- Joining Date
- Salary Effective Date
- Working Days Per Month
- Daily Salary
- Half-Day Salary
- Hourly Salary
- Total Leave Deductions
- Net Salary

Automatically calculate:

Daily Salary = Monthly Salary / Configured Working Days

Half-Day Deduction = Daily Salary / 2

Full-Day Deduction = Daily Salary

Calculate salary deductions based on approved permission records and applicable leave rules.

Management must be able to update monthly salaries whenever necessary.

IMPORTANT:

Do not hardcode employee salary amounts.

Only Super Admin can view and modify salary details.

Employees must not be able to view other employees' salary information.

Maintain salary calculation history and audit logs.

---

# 2. EVENT MANAGEMENT SYSTEM

Create a dedicated Event Management feature integrated into the existing MG-OCC application.

## 2.1 Event Categories

Support the following event types:

- Employee Birthday
- Company Programs
- Company Events
- Employee Interviews
- Guest Visits
- Business Meetings
- Special Occasions
- Other Events

## 2.2 Employee Birthday Management

Use the existing employee profile information.

Add a Date of Birth field if it does not already exist.

Automatically identify upcoming employee birthdays.

Display:

- Employee Name
- Birthday Date
- Employee Photo
- Days Remaining

Display birthday events month-wise.

On an employee's birthday, display an automatic birthday notification on the dashboard.

Example:

"Today is Ajay's Birthday! Wish him a Happy Birthday."

Do not create duplicate employee records for birthday management.

## 2.3 Monthly Event Organisation

Organise events month-wise.

Provide:

- January
- February
- March
- April
- May
- June
- July
- August
- September
- October
- November
- December

Management must be able to select a month and view all scheduled events.

## 2.4 Event Creation

Super Admin must be able to create events with:

- Event Title
- Event Category
- Event Description
- Event Date
- Start Time
- End Time
- Location
- Participants
- Assigned Employee
- Event Status
- Remarks

Allow event editing and cancellation.

Employees must be able to view events relevant to them.

---

# 3. MONTHLY CALENDAR & GOOGLE MEET INTEGRATION

Enhance MG-OCC with an interactive calendar system.

## 3.1 Calendar Interface

Create a calendar with:

- Monthly View
- Weekly View
- Daily View
- Previous Month
- Next Month
- Today's Date

The calendar must use Asia/Kolkata timezone.

## 3.2 Meeting Scheduling

Management must be able to click a date on the calendar and create a meeting.

Meeting information:

- Meeting Title
- Meeting Date
- Start Time
- End Time
- Meeting Description
- Participants
- Meeting Platform
- Google Meet Link
- Created By
- Meeting Status

## 3.3 Google Meet Link

Allow Management to enter or generate a Google Meet meeting link.

Where Google Calendar API integration is configured, support creating Google Meet links automatically.

If API credentials are unavailable, allow manual Google Meet link entry.

## 3.4 Calendar Display

After saving a meeting, display it directly on the relevant calendar date and time.

Example:

Date: 28 December 2026

10:00 AM – 11:00 AM

Meeting: Client Discussion

Platform: Google Meet

Display the meeting title and timing inside the calendar.

When users click the meeting, open its complete details.

Provide a Join Meeting button when a valid meeting link is available.

Prevent overlapping meetings where applicable and show a scheduling warning.

Employees must only see meetings they are authorised to access.

---

# 4. REMINDER MANAGEMENT SYSTEM

Create an automatic reminder system for tasks and important business activities.

## 4.1 Task Deadline Reminders

Integrate reminders directly with the existing Task Management module.

Whenever Management assigns a task, the system must use the existing task due date and due time.

Example:

Task: Customer Document Verification

Assigned Employee: Ajay

Deadline: 10 December 2026, 05:00 PM

If the task remains incomplete, automatically send reminders.

## 4.2 Daily Pending Task Reminders

If a task is not completed before its deadline:

- Generate an automatic reminder.
- Notify the assigned employee.
- Notify Super Admin.
- Continue reminding the employee daily until the task is completed.

Example notification:

"Your task is still pending. Kindly make sure to complete it."

Include:

- Task Title
- Assigned Employee
- Due Date
- Due Time
- Current Status

## 4.3 Reminder Rules

1. Reminders must stop automatically when a task is marked Completed.
2. Completed tasks must not receive further pending reminders.
3. Blocked tasks should be identified separately.
4. Overdue tasks must be highlighted.
5. Prevent duplicate reminders within the same scheduled reminder interval.
6. Allow Management to configure reminder frequency.
7. Use server-side scheduled jobs, not browser-only timers.

## 4.4 Other Reminders

Allow Management to create reminders for:

- Bill Payments
- Meetings
- Employee Events
- Customer Follow-ups
- B2B Partner Follow-ups
- Important Company Activities

Support:

- One-time reminders
- Daily reminders
- Weekly reminders
- Monthly reminders
- Custom reminders

Continue recurring reminders until the relevant item is marked completed or the reminder is disabled.

Use the existing MG-OCC notification system wherever possible.

---

# 5. BILL & RECURRING PAYMENT MANAGEMENT

Create a Bill Management module for tracking company subscriptions and recurring expenses.

Integrate it into the existing Financial Records module without replacing the current financial functionality.

## 5.1 Bill Categories

Support:

- Airtel Mobile Bills
- Airtel Internet Bills
- Wi-Fi Bills
- Broadband Bills
- Software Subscriptions
- Domain Renewals
- Hosting Payments
- Office Expenses
- Other Recurring Payments

## 5.2 Bill Information

Each bill must contain:

- Bill Name
- Provider Name
- Category
- Account Number / Customer ID
- Bill Amount
- Billing Date
- Due Date
- Payment Frequency
- Payment Method
- Reference Number
- Supporting Invoice
- Assigned Employee
- Remarks
- Payment Status

Payment statuses:

- Upcoming
- Due
- Overdue
- Paid
- Pending Verification

## 5.3 Recurring Payment Management

Support:

- Monthly Payments
- Quarterly Payments
- Half-Yearly Payments
- Yearly Payments
- Custom Recurring Payments

Automatically generate the next payment reminder based on the configured payment frequency.

Example:

Airtel Wi-Fi Bill

Amount: ₹999

Due Date: 10 January 2027

Status: Upcoming

## 5.4 Payment Notifications

Notify Management about:

- Upcoming bill payments.
- Bills due today.
- Overdue bills.
- Payment completion.
- Failed or pending payment verification.

Allow Management to mark a bill as Paid.

Store payment history.

Do not automatically initiate payments or access bank accounts.

---

# 6. TASK COMPLETION TIMELINE & EMPLOYEE PERFORMANCE TRACKING

This is an important enhancement to the existing Task Management module.

Extend the current task system to measure whether employees complete assigned tasks within the given deadline.

Do not replace the existing task statuses.

Retain:

- Pending
- In Progress
- Bidding
- Completed
- Blocked

## 6.1 Task Deadline Tracking

Every task must maintain:

- Task Creation Date
- Task Assignment Date
- Task Due Date
- Task Due Time
- Actual Completion Date
- Actual Completion Time
- Assigned Employee
- Task Status

When an employee completes a task, automatically record the exact completion timestamp using the server/database time.

Do not allow employees to manually change the actual completion timestamp.

## 6.2 Timely Completion Calculation

Compare:

Actual Completion Date and Time

WITH

Assigned Task Deadline.

Determine the completion result automatically.

Use the following classifications:

1. Timely Completed
2. Late Completed
3. Pending
4. Overdue
5. Blocked

Rules:

- If completed before the deadline, classify as Timely Completed.
- If completed exactly at the deadline, classify as Timely Completed.
- If completed after the deadline, classify as Late Completed.
- If the deadline passes without completion, classify as Overdue.
- If the task is still pending before the deadline, classify as Pending.

IMPORTANT:

Do not rely only on the current task status to determine performance.

Maintain actual completion timestamps and deadline comparison history.

## 6.3 Management Dashboard Display

Enhance the existing Super Admin dashboard with additional task performance indicators.

Display:

- Total Tasks Assigned
- Timely Completed Tasks
- Late Completed Tasks
- Pending Tasks
- Overdue Tasks
- Blocked Tasks

Use the following visual indicators:

Green Box – Timely Completed

Red Box – Late Completed

Orange Box – Overdue

Yellow Box – Pending

Grey Box – Blocked

Display these indicators without changing the existing dashboard layout or design system.

Management must be able to click each indicator and navigate to the corresponding filtered task list.

## 6.4 Employee Dashboard Display

Ajay and GP must be able to see their own task performance.

Display:

- Total Assigned Tasks
- Completed Tasks
- Timely Completed Tasks
- Late Completed Tasks
- Pending Tasks
- Overdue Tasks
- Blocked Tasks

Provide an employee-specific task completion history.

Employees must only see their own performance information.

## 6.5 Task Completion Timeline

Create a detailed timeline for every employee.

Example:

Task: Customer Document Verification

Assigned Date: 08 December 2026

Deadline: 10 December 2026 – 05:00 PM

Completed Date: 10 December 2026 – 03:30 PM

Result: Timely Completed

Display the result in a green indicator.

Another example:

Task: University Application Processing

Assigned Date: 08 December 2026

Deadline: 10 December 2026 – 05:00 PM

Completed Date: 11 December 2026 – 10:00 AM

Result: Late Completed

Display the result in a red indicator.

## 6.6 Employee Performance Reports

Allow Management to filter performance records by:

- Employee
- Date Range
- Month
- Task Status
- Timely Completed
- Late Completed
- Overdue

Display actual counts rather than relying only on percentages.

Provide CSV export and print functionality using the existing report infrastructure.

Maintain historical task completion information even if task deadlines are subsequently edited.

Record deadline changes in task activity history.

---

# 7. LOGIN PAGE – SHOW / HIDE PASSWORD

Enhance the existing login page with a password visibility option.

Currently, the password field does not display an eye icon.

Add a Show / Hide Password control.

Requirements:

- Display an eye icon inside the password input.
- Clicking the eye icon must reveal the password.
- Clicking again must hide the password.
- Use Lucide icons: Eye and EyeOff.
- Maintain the existing login page design.
- Do not change the login form layout.
- Do not change authentication logic.
- Do not compromise password security.
- Maintain mobile responsiveness.
- Ensure the icon is accessible using keyboard navigation.

This must be a small UI enhancement only.

---

# 8. DATABASE & BACKEND REQUIREMENTS

Integrate the new features into the existing Supabase PostgreSQL database.

Inspect the existing schema before creating new tables.

Create new tables or extend existing tables where appropriate.

Suggested database structures:

1. employee_salary_details
2. permission_requests
3. permission_approval_history
4. company_events
5. calendar_events
6. task_reminders
7. bill_records
8. bill_payment_history
9. task_completion_history
10. employee_performance_records

Use:

- UUID primary keys.
- Foreign key relationships.
- Created timestamps.
- Updated timestamps.
- Appropriate indexes.
- Database constraints.
- Server-side validation.

Do not create duplicate tables if equivalent existing structures are already available.

## Security

Implement proper Supabase Row Level Security.

Super Admin:

- Organisation-wide access.
- Full salary management.
- Permission approval.
- Event management.
- Calendar management.
- Bill management.
- Employee performance monitoring.

Employees:

- View their own permission records.
- Submit their own permission requests.
- View their own task performance.
- View authorised events and meetings.
- View their own reminders.
- No access to other employees' salary information.
- No access to management-only settings.

All permissions must be enforced server-side and through database RLS.

---

# 9. TESTING REQUIREMENTS

Test every additional feature before marking it complete.

PERMISSION TESTS:

- Exactly 6 hours must not deduct leave.
- 6 hours and 1 minute must deduct half-day leave.
- 12 hours must deduct one full-day leave.
- Verify salary deduction calculations.
- Verify employee privacy.

EVENT TESTS:

- Create employee birthday events.
- Create company programs.
- Create interview events.
- Verify monthly event display.

CALENDAR TESTS:

- Create Google Meet meeting.
- Verify date and timing.
- Verify calendar display.
- Verify meeting details and Join Meeting link.

REMINDER TESTS:

- Assign a task with a deadline.
- Allow deadline to pass.
- Verify automatic reminders.
- Complete the task.
- Verify reminders stop.

BILL MANAGEMENT TESTS:

- Create Airtel bill.
- Set due date.
- Verify payment reminders.
- Mark payment as Paid.
- Verify payment history.

TASK PERFORMANCE TESTS:

- Complete task before deadline.
- Verify green Timely Completed indicator.
- Complete task after deadline.
- Verify red Late Completed indicator.
- Leave task incomplete after deadline.
- Verify Overdue indicator.
- Verify employee-specific performance dashboards.

LOGIN TEST:

- Verify Show Password.
- Verify Hide Password.
- Verify authentication remains functional.

---

# 10. IMPLEMENTATION RULES

Implement the features in the following order:

Phase A – Permission & Salary Management

Phase B – Event Management

Phase C – Monthly Calendar & Google Meet

Phase D – Reminder Management

Phase E – Bill & Recurring Payment Management

Phase F – Task Completion Timeline & Employee Performance

Phase G – Login Password Visibility

Phase H – Database Integration & Security Testing

After each phase:

1. Inspect the existing implementation.
2. Make the required modifications.
3. Preserve existing components.
4. Run TypeScript checks.
5. Run the production build.
6. Test the relevant functionality.
7. Fix any errors.
8. Report completed and pending work.

Do not mark any feature as complete until it has been implemented and tested.

FINAL REQUIREMENT:

The objective is to enhance the existing MG-OCC application with these additional business management capabilities while preserving the existing design, dashboard, components, authentication and working functionality.

**DO NOT REBUILD MG-OCC. ENHANCE THE EXISTING PROJECT ONLY.**