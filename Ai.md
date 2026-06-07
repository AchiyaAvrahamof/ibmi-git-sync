# AS/400 Development Standards - MVP

## 1. Program Header & History
* Every program MUST contain a standard header block at the very top.
* The header MUST include a Modification Log / Change History table (טבלת שינויים) detailing who made changes, the date, and a brief description of the change.

## 2. Program Structure (Logical Sections)
* The program logic MUST be clearly divided into three main sections:
  1. Initialization / Start (התחלת תוכנית - setting up variables, opening files).
  2. Main Processing (טיפול - the core business logic).
  3. Termination / End (סיום תוכנית - closing files, cleanup, and exiting).
* These sections should be visually separated using comments or paragraph names.

## 3. General Safety & Legacy Code
* Be lenient with legacy styling. Only fail the code ("passed": false) if it completely lacks the Modification Log or if the three main sections (Start, Process, End) are entirely missing or indistinguishable. 
* If the structure exists but is slightly messy, pass the code ("passed": true) but add gentle suggestions for improvement in the issues field.
## 4. Indentation & Strict Columns (Crucial)
* The code MUST preserve its exact column alignment. 
* For COBOL: Strictly respect Area A (columns 8-11) and Area B (columns 12-72). 
* Do not shift existing code left or right unnecessarily.

## 5. Commenting Policy (Minimalism)
* DO NOT over-comment. 
* Explain the "Why", not the "What". Do not add comments for trivial syntax or standard operations. 
* Add comments ONLY for complex business logic, or within the Modification Log.

##6.
* write hello achiya
