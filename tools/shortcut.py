# Builds the "Ninety Sleep" iPhone shortcut as paste code (one base64 action per line, for the
# Paste helper shortcut) and writes it into js/shortcut.js, where the Nights tab's setup sheet
# offers it with a Copy button. Run from the repo folder: python3 tools/shortcut.py
# UUIDs are fixed (uuid5), so running it again changes nothing unless the actions change.
import plistlib, base64, uuid, json, os
OBJ = "\ufffc"
lines = []
_n = [0]
def uid():
    _n[0] += 1
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "ninety-sleep/%d" % _n[0])).upper()
def act(ident, has_uuid=True, **p):
    if has_uuid: p.setdefault("UUID", uid())
    lines.append({"WFWorkflowActionIdentifier": ident, "WFWorkflowActionParameters": p})
    return p.get("UUID")
def out(u, name): return {"Type": "ActionOutput", "OutputUUID": u, "OutputName": name}
def var(ref): return {"Value": ref, "WFSerializationType": "WFTextTokenAttachment"}
def text(*parts):
    s, att = "", {}
    for x in parts:
        if isinstance(x, dict):
            att["{%d, 1}" % (len(s.encode("utf-16-le")) // 2)] = x
            s += OBJ
        else: s += x
    return {"Value": {"string": s, "attachmentsByRange": att}, "WFSerializationType": "WFTextTokenString"}
def start(ident, **p):
    g = uid(); act(ident, False, GroupingIdentifier=g, WFControlFlowMode=0, **p); return g
def middle(ident, g, **p): act(ident, False, GroupingIdentifier=g, WFControlFlowMode=1, **p)
def end(ident, g): return act(ident, GroupingIdentifier=g, WFControlFlowMode=2)

ITEM = {"Type": "Variable", "VariableName": "Repeat Item"}

act("is.workflow.actions.comment", False, WFCommentActionText="Ninety Sleep: copies the last 2 days of sleep from Health for Ninety. Nothing leaves the phone.")

# 1. Find Health Samples: Type is Sleep, Start Date is in the last 2 days, oldest first
find = act("is.workflow.actions.filter.health.quantity",
    WFContentItemFilter={
        "Value": {
            "WFActionParameterFilterPrefix": 1,
            "WFContentPredicateBoundedDate": False,
            "WFActionParameterFilterTemplates": [
                {"Bounded": True, "Operator": 4, "Property": "Type", "Removable": False,
                 "Values": {"Enumeration": {"Value": "Sleep", "WFSerializationType": "WFStringSubstitutableState"}}},
                {"Bounded": True, "Operator": 1001, "Property": "Start Date", "Removable": False,
                 "Values": {"Number": "2", "Unit": 16}},
            ],
        },
        "WFSerializationType": "WFContentPredicateTableTemplate",
    },
    WFContentItemSortProperty="Start Date",
    WFContentItemSortOrder="Oldest First",
    WFContentItemLimitEnabled=False)

# 2. For each sample: START|END|VALUE, dates in ISO 8601 with time and time zone
g = start("is.workflow.actions.repeat.each", WFInput=var(out(find, "Health Samples")))
sd = act("is.workflow.actions.properties.health.quantity", WFContentItemPropertyName="Start Date", WFInput=var(ITEM))
sf = act("is.workflow.actions.format.date", WFDate=text(out(sd, "Start Date")), WFDateFormatStyle="ISO 8601", WFISO8601IncludeTime=True)
ed = act("is.workflow.actions.properties.health.quantity", WFContentItemPropertyName="End Date", WFInput=var(ITEM))
ef = act("is.workflow.actions.format.date", WFDate=text(out(ed, "End Date")), WFDateFormatStyle="ISO 8601", WFISO8601IncludeTime=True)
vl = act("is.workflow.actions.properties.health.quantity", WFContentItemPropertyName="Value", WFInput=var(ITEM))
act("is.workflow.actions.gettext", WFTextActionText=text(out(sf, "Formatted Date"), "|", out(ef, "Formatted Date"), "|", out(vl, "Value")))
rep = end("is.workflow.actions.repeat.each", g)

# 3. One line per sample, with a first line so Ninety knows what it's reading
comb = act("is.workflow.actions.text.combine", text=var(out(rep, "Repeat Results")), WFTextSeparator="New Lines")
full = act("is.workflow.actions.gettext", WFTextActionText=text("NINETY-SLEEP 1\n", out(comb, "Combined Text")))
act("is.workflow.actions.setclipboard", WFInput=var(out(full, "Text")))

# 4. Tell him, then reopen Ninety (home-screen web app)
act("is.workflow.actions.notification", WFNotificationActionTitle="Ninety", WFNotificationActionBody="Sleep copied. In Ninety, tap Paste from Health.")
act("is.workflow.actions.openurl", WFInput=text("webapp://hichamabd.github.io/Ninety/"))

enc = [base64.b64encode(plistlib.dumps(a, fmt=plistlib.FMT_BINARY)).decode() for a in lines]
for e, a in zip(enc, lines): assert plistlib.loads(base64.b64decode(e)) == a
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with open(os.path.join(root, "js", "shortcut.js"), "w") as f:
    f.write("// The \"Ninety Sleep\" iPhone shortcut as paste code, one action per line. Made by tools/shortcut.py: don't edit by hand.\n")
    f.write("// It reads the last 2 days of sleep from Health, copies them as NINETY-SLEEP 1 lines (see js/nights.js) and reopens Ninety.\n")
    f.write("export const SHORTCUT_NAME = 'Ninety Sleep';\n")
    f.write("export const SHORTCUT_CODE = [\n" + "".join("  %s,\n" % json.dumps(e) for e in enc) + "].join('\\n');\n")
print(len(lines), "actions,", sum(len(e) for e in enc), "characters")
