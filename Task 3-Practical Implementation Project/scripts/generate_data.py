"""Create the synthetic training set (templates x phrases). Not real user data."""
import csv
import random
from pathlib import Path

ISSUES = {
    "Network": ["wifi is not connecting", "internet speed is very slow", "lan port is dead",
                "network keeps disconnecting", "cannot access the college website",
                "router in the lab is offline", "vpn connection fails", "no signal in the library"],
    "Hardware": ["computer does not switch on", "printer is jammed", "keyboard keys are not working",
                 "monitor screen is flickering", "projector shows no display", "mouse is broken",
                 "laptop battery drains quickly", "cpu fan makes loud noise"],
    "Software": ["application crashes on opening", "software license has expired",
                 "python installation is failing", "antivirus update shows an error",
                 "operating system is stuck on update", "need ms office installed",
                 "browser freezes often", "compiler gives a missing library error"],
    "Account": ["forgot my password", "cannot login to the student portal", "my account is locked",
                "email id is not activated", "otp is not received for sign in",
                "profile shows the wrong name", "need access to the exam portal",
                "my account was hacked"],
    "Facilities": ["ceiling fan is not working", "water cooler is leaking", "classroom light is broken",
                   "air conditioner is not cooling", "bench and chair are damaged",
                   "washroom tap is leaking", "switch board is sparking", "window glass is cracked"],
}
PRIORITY = {
    "High": ["This is urgent, {p} is completely blocked.", "Exam is today and {p} cannot work.",
             "Please fix immediately, it affects {p}."],
    "Medium": ["It is slowing down the work of {p}.", "Please resolve this week for {p}.",
               "This has been happening to {p} for some days."],
    "Low": ["No hurry, {p} can manage for now.", "Minor issue noticed by {p}.",
            "Please check whenever {p} gets time."],
}
# v2: domain vocabulary so the model learns words, not only whole template sentences.
VOCAB = {
    "Network": "wifi wireless internet ethernet cable lan router hotspot connection online website signal coverage bandwidth download network",
    "Hardware": "pc computer desktop laptop printer printout scanner keyboard mouse monitor screen display projector charger battery usb boot",
    "Software": "software application program install installation update license windows ide compiler matlab excel database crash activation",
    "Account": "login sign password passcode account portal profile otp verification code email mail locked username",
    "Facilities": "fan light tube water cooler tap washroom ac air conditioner plug switch wire electric desk chair window wall door",
}
URGENCY = {
    "High": ["urgent", "exam today", "deadline tonight", "demo in an hour", "completely stuck",
             "nobody can work", "need it now", "dangerous", "closes today", "students are waiting"],
    "Medium": ["please fix this week", "since yesterday", "for two days", "keeps happening",
               "is slow", "stopped working", "please resolve", "need help"],
    "Low": ["no hurry", "not urgent", "whenever convenient", "when you get a chance",
            "minor issue", "small annoyance", "when free", "not important", "sometime"],
}
PREFIX = ["", "Hello, ", "Since morning ", "In lab 2 ", "Kindly note that "]
PEOPLE = ["our class", "the whole batch", "me", "the staff", "my team"]

rng = random.Random(42)
rows = []
for category, issues in ISSUES.items():
    for issue in issues:
        for priority, tails in PRIORITY.items():
            for tail in tails:
                text = f"{rng.choice(PREFIX)}{issue}. {tail.format(p=rng.choice(PEOPLE))}"
                rows.append((text, category, priority))
for category, words in VOCAB.items():
    for _ in range(120):
        priority = rng.choice(list(URGENCY))
        picked = " ".join(rng.sample(words.split(), 3))
        rows.append((f"{picked} {rng.choice(URGENCY[priority])}", category, priority))
rng.shuffle(rows)
out = Path(__file__).resolve().parent.parent / "data" / "train.csv"
with out.open("w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["text", "category", "priority"])
    w.writerows(rows)
print(len(rows), "rows written")
