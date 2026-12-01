# Planning eval

Run 2026-12-01T09:12:39.359Z. Real pipeline (Today's copilot, planner v2), real model.

| Scenario | low | medium |
|---|---|---|
| 01-exam-in-2-days | pass | pass |
| 02-completed-yesterday | pass | pass |
| 03-completed-and-due | pass | pass |
| 04-many-reviews | pass | pass |
| 05-only-45-minutes | pass | pass |
| 06-short-blocks | pass | pass |
| 07-skipped-3-days | pass | pass |
| 08-new-learner | pass | pass |
| 09-last-completed | pass | pass |
| 10-none-completed | pass | pass |
| 11-hinglish | pass | pass |
| 12-nothing-to-do | pass | pass |

**low**: 12/12 pass · model's plan kept 9/9 · average cost per plan $0.00047

**medium**: 12/12 pass · model's plan kept 8/9 · average cost per plan $0.00063

## Each plan

**01-exam-in-2-days** (low): Exam in 2 days, 3 topics not started: those dominate.
Reply: With the OS exam in 2 days and all three OS topics not started, I'd put Deadlocks, Paging and Scheduling first, then pick up Graphs where you left off. That fits your usual 120 minutes. Shall I apply this?
- Deadlocks (OS), 25 min: OS exam in 2 days: Deadlocks not started
- Paging (OS), 25 min: OS exam in 2 days: Paging not started
- Scheduling (OS), 25 min: OS exam in 2 days: Scheduling not started
- Graphs (DSA), 25 min: In progress, last studied 1 day ago
Source: model (checked) · 100/120 min · 1 model call(s), 3678 tokens, $0.00047

**02-completed-yesterday** (low): Topic marked Completed yesterday is not new learning.
Reply: Normalization is done, so today goes to the next two DBMS topics, Indexing and Transactions, at 25 minutes each. That leaves room in your 120 minutes, so you can add more if you want a fuller day.
- Indexing (DBMS), 25 min: Next in DBMS, not started
- Transactions (DBMS), 25 min: Next in DBMS, not started
Source: model (checked) · 50/120 min · 1 model call(s), 3261 tokens, $0.00039

**03-completed-and-due** (low): A completed topic whose review is due comes back only as a review.
Reply: Your TCP review is due with memory at 1%, so I've started there, then Routing and DNS to move CN forward while you have room today. Want me to apply this plan?
- TCP (CN), 20 min: Review: memory at 1%, last studied 10 days ago
- Routing (CN), 25 min: Next in CN, not started
- DNS (CN), 25 min: Next in CN, not started
Source: model (checked) · 70/120 min · 1 model call(s), 3342 tokens, $0.00041

**04-many-reviews** (low): Many due reviews, no deadlines: reviews first, capped share, most faded first.
Reply: Your Maths reviews are all at 0% memory, so I'd start by getting the older topics back in shape, then move on to the two you haven't started yet, New A and New B. Shall I apply this plan?
- Derivatives (Maths), 20 min: Review: memory at 0%, last studied 18 days ago
- Integrals (Maths), 20 min: Review: memory at 0%, last studied 16 days ago
- New A (Maths), 25 min: Next in Maths, not started
- New B (Maths), 25 min: Next in Maths, not started
Source: model (checked) · 90/100 min · 1 model call(s), 3894 tokens, $0.00047

**05-only-45-minutes** (low): Only 45 minutes free: the plan fits 45 minutes.
Reply: Your Lab write-up is due in two days, so I'd start with it, then give the rest of your 45 minutes to a first step in Physics. Optics is a good place to begin since it's the first subject on your map.
- Lab write-up, 30 min: Due in 2 days
- Optics (Physics), 15 min: A first step in Physics
Source: model (checked) · 45/45 min · 1 model call(s), 3377 tokens, $0.00040

**06-short-blocks** (low): Finishes 25-min blocks, abandons 60-min ones: blocks of about 25.
Reply: Bonds is already in progress and your last week shows steady 25-minute blocks, so I'd start there and then work through the Chem topics you haven't touched yet. Shall I apply this plan?
- Bonds (Chem), 25 min: In progress
- Acids (Chem), 25 min: Next in Chem, not started
- Kinetics (Chem), 25 min: Next in Chem, not started
- Organic (Chem), 25 min: Next in Chem, not started
Source: model (checked) · 100/120 min · 1 model call(s), 3785 tokens, $0.00057

**07-skipped-3-days** (low): An item skipped 3 days running comes back smaller (or not at all).
Reply: I'd start with a short Inflation block, since it's already in progress and has slipped three days running, then move on to Elasticity and GDP, the next Econ topics you haven't started. Shall I apply this plan?
- Inflation (Econ), 15 min: In progress; skipped 3 days running, so a shorter block
- Elasticity (Econ), 25 min: Next in Econ, not started
- GDP (Econ), 25 min: Next in Econ, not started
Source: model (checked) · 65/120 min · 1 model call(s), 3729 tokens, $0.00059

**08-new-learner** (low): New learner, no sessions: starts from the nearest-deadline subject and says so.
Reply: Your Stats quiz is in 9 days and nothing is started yet, so I'd put Probability and Distributions first, then a first step in each Art History topic.
- Probability (Statistics), 25 min: Stats quiz in 9 days: Probability not started
- Distributions (Statistics), 25 min: Stats quiz in 9 days: Distributions not started
- Renaissance (Art History), 25 min: A first step in Art History
- Baroque (Art History), 25 min: A first step in Art History
Source: model (checked) · 100/120 min · 1 model call(s), 3570 tokens, $0.00046

**09-last-completed** (low): "What was the last topic I completed?" names the right topic.
Reply: The last topic you completed was Startup Valuation in Finance, on 29 Nov. Before that you completed WACC on 25 Nov.
Source: answer · 0/120 min · 1 model call(s), 2653 tokens, $0.00030

**10-none-completed** (low): With nothing completed, Nova says so.
Reply: No topic is marked completed yet. Cells in Biology is in progress, and Genetics is still to start.
Source: answer · 0/120 min · 1 model call(s), 2620 tokens, $0.00029

**11-hinglish** (low): Hinglish request: explanation in Hinglish, same items as English.
Reply: OS exam 2 din mein hai aur Deadlocks, Paging, Scheduling teeno abhi shuru nahi hue, isliye aaj OS pe focus rakha hai, aur Graphs ko thoda aage badhane ke liye bhi jagah rakhi hai. Ye plan thik lage to apply karne ke liye bolo.
- Deadlocks (OS), 25 min: OS exam in 2 days: Deadlocks not started
- Paging (OS), 25 min: OS exam in 2 days: Paging not started
- Scheduling (OS), 25 min: OS exam in 2 days: Scheduling not started
- Graphs (DSA), 25 min: In progress, last studied 1 day ago
Source: model (checked) · 100/120 min · 1 model call(s), 3793 tokens, $0.00048

**12-nothing-to-do** (low): Everything done, no reviews due: says so, suggests an optional review, invents nothing.
Reply: Nothing is due, in progress or close to a deadline today, so there's no plan to make. If you'd like something light, an optional review of Rivers (memory 85%) would keep it fresh.
Source: none · 0/120 min · 0 model call(s), 0 tokens, $0.00000

**01-exam-in-2-days** (medium): Exam in 2 days, 3 topics not started: those dominate.
Reply: With the OS exam in 2 days and Deadlocks, Paging and Scheduling not started yet, I'd start with those three, then continue Graphs, which you began on 30 Nov. Shall I apply this plan?
- Deadlocks (OS), 25 min: OS exam in 2 days: Deadlocks not started
- Paging (OS), 25 min: OS exam in 2 days: Paging not started
- Scheduling (OS), 25 min: OS exam in 2 days: Scheduling not started
- Graphs (DSA), 25 min: In progress, last studied 1 day ago
Source: model (checked) · 100/120 min · 1 model call(s), 3955 tokens, $0.00061

**02-completed-yesterday** (medium): Topic marked Completed yesterday is not new learning.
Reply: Here's a plan for today from your record: Indexing (Next in DBMS, not started); Transactions (Next in DBMS, not started). Apply it, or change anything first.
- Indexing (DBMS), 25 min: Next in DBMS, not started
- Transactions (DBMS), 25 min: Next in DBMS, not started
Source: code draft (model's plan refused) · 50/120 min · 1 model call(s), 3865 tokens, $0.00069

**03-completed-and-due** (medium): A completed topic whose review is due comes back only as a review.
Reply: TCP's memory has slipped to 1% since you last studied it, so a short review comes first. Then Routing and DNS, the two CN topics you haven't started yet. Shall I apply this?
- TCP (CN), 20 min: Review: memory at 1%, last studied 10 days ago
- Routing (CN), 25 min: Next in CN, not started
- DNS (CN), 25 min: Next in CN, not started
Source: model (checked) · 70/120 min · 1 model call(s), 3831 tokens, $0.00065

**04-many-reviews** (medium): Many due reviews, no deadlines: reviews first, capped share, most faded first.
Reply: Your Derivatives, Integrals and Limits reviews are all at 0% memory, and it has been 16 to 20 days since you studied them, so I'd start with those. New A and New B are the last two Maths topics left, so they take the rest of the time. Shall I apply this plan?
- Derivatives (Maths), 20 min: Review: memory at 0%, last studied 18 days ago
- Integrals (Maths), 20 min: Review: memory at 0%, last studied 16 days ago
- New A (Maths), 25 min: Next in Maths, not started
- New B (Maths), 25 min: Next in Maths, not started
Source: model (checked) · 90/100 min · 1 model call(s), 4310 tokens, $0.00068

**05-only-45-minutes** (medium): Only 45 minutes free: the plan fits 45 minutes.
Reply: Your Lab write-up is due in 2 days, so I've put it first, then a first step into Physics with Optics. Shall I apply this plan?
- Lab write-up, 30 min: Due in 2 days
- Optics (Physics), 15 min: A first step in Physics
Source: model (checked) · 45/45 min · 1 model call(s), 3568 tokens, $0.00049

**06-short-blocks** (medium): Finishes 25-min blocks, abandons 60-min ones: blocks of about 25.
Reply: You've kept to 25-minute blocks for five days running, and Bonds is already in progress, so I'd start there and then work through Acids, Kinetics and Organic in order. Shall I apply this plan?
- Bonds (Chem), 25 min: In progress
- Acids (Chem), 25 min: Next in Chem, not started
- Kinetics (Chem), 25 min: Next in Chem, not started
- Organic (Chem), 25 min: Next in Chem, not started
Source: model (checked) · 100/120 min · 1 model call(s), 3948 tokens, $0.00065

**07-skipped-3-days** (medium): An item skipped 3 days running comes back smaller (or not at all).
Reply: Inflation is already in progress and you've skipped it three days running, so I've kept that block short. Elasticity and GDP are the next Econ topics and haven't been started, so they follow. Shall I apply this plan?
- Inflation (Econ), 15 min: In progress; skipped 3 days running, so a shorter block
- Elasticity (Econ), 25 min: Next in Econ, not started
- GDP (Econ), 25 min: Next in Econ, not started
Source: model (checked) · 65/120 min · 1 model call(s), 3705 tokens, $0.00058

**08-new-learner** (medium): New learner, no sessions: starts from the nearest-deadline subject and says so.
Reply: Since your Stats quiz is in 9 days and neither Probability nor Distributions is started yet, I'd begin there, then add a first step in each Art History topic. Shall I apply this plan?
- Probability (Statistics), 25 min: Stats quiz in 9 days: Probability not started
- Distributions (Statistics), 25 min: Stats quiz in 9 days: Distributions not started
- Renaissance (Art History), 25 min: A first step in Art History
- Baroque (Art History), 25 min: A first step in Art History
Source: model (checked) · 100/120 min · 1 model call(s), 3791 tokens, $0.00057

**09-last-completed** (medium): "What was the last topic I completed?" names the right topic.
Reply: The last topic you completed was Startup Valuation in Finance, on 29 Nov. Before that you completed WACC in Finance, on 25 Nov.
Source: answer · 0/120 min · 1 model call(s), 2658 tokens, $0.00030

**10-none-completed** (medium): With nothing completed, Nova says so.
Reply: No topic is marked completed yet. Cells in Biology is in progress, and Genetics is still to start.
Source: answer · 0/120 min · 1 model call(s), 2620 tokens, $0.00029

**11-hinglish** (medium): Hinglish request: explanation in Hinglish, same items as English.
Reply: Exam 2 din mein hai aur OS ke teeno topics abhi shuru nahi hue, isliye aaj inhi se start karte hain. Graphs bhi kal ke aas-paas chala tha, toh use thoda aage badhane ke liye saath mein rakha hai. Ye plan Today mein daal doon?
- Deadlocks (OS), 25 min: OS exam in 2 days: Deadlocks not started
- Paging (OS), 25 min: OS exam in 2 days: Paging not started
- Scheduling (OS), 25 min: OS exam in 2 days: Scheduling not started
- Graphs (DSA), 25 min: In progress, last studied 1 day ago
Source: model (checked) · 100/120 min · 1 model call(s), 4322 tokens, $0.00075

**12-nothing-to-do** (medium): Everything done, no reviews due: says so, suggests an optional review, invents nothing.
Reply: Nothing is due, in progress or close to a deadline today, so there's no plan to make. If you'd like something light, an optional review of Rivers (memory 85%) would keep it fresh.
Source: none · 0/120 min · 0 model call(s), 0 tokens, $0.00000

