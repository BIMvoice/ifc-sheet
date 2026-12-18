# Roadmap: what is planned but not being built

Issues are for users: bugs and requests that people report. Our own planned and in-progress work is never an issue. Directions and parked ideas live here, with a link to the closed issue that holds their full text where there is one; work being built now lives on the project board and in open pull requests. When a user asks for one of these, they open an issue and we build it.

## Directions

- **A modern interaction model, not an AutoCAD clone** (#168). Done: AutoCAD mode is opt-in (#224, #762, #772), and many tools are direct (#750, #755, #760 to #765, #770, #776, #778, #781, #803). The UX principles are in `docs/contributing/ux-principles.md`. Arranging views on a sheet is direct: a drawing is dragged with a live alignment guide (#750), resized by its grips, and lined up or spaced from a card or the palette. The Wall audit of 2026-12-17 brought the annotate tools and the Wall's actions to the palette under plain words (#1101, #1104, #1105), Cancel beside Done (#1102) and a preview for Trim and Extend. Since then what a command says shows as a toast with AutoCAD mode off (#1108), LINESTYLE's pens and colour, Mirror's "erase source" and Line's "close" are buttons (#1109, #1110, #1112, #1113), and DIMALL, TAGALL and LEVELALL show what they would add before adding it (#1118). Left from that audit: the options of Axis (its label, bubble, ends and size) can only be typed.
- **Milestone 1: IFC in, drawings out** (#557). The order of work is done, including joined cut faces (#349: #813, #815) and plans above and below the cut (#490: #811, #824, #847). The acceptance set holds all ten planned models (`docs/guide/acceptance-set.md`). The outcome was reprinted on 2026-12-17: the defects the 2026-12-16 pass found are fixed (#1074, #1077, #1079, #1080, #1084, #1085, #1086), every DXF of the ten models passes ezdxf's audit, and FreeCAD opens the sheets tried on it (#1095). Since then a pair of drawings too wide to sit side by side is stacked before the set takes a larger paper, so C20 and rvt01 print on A1 (#1098), and the sections of a sheet share a ground line (#1100). skolebygg stays on A0 on purpose: its plans are 89 × 84 m at 1:200. The diagonal lines across BIMcollab's elevations were checked (2026-12-18): they are the model's own hybrid columns, each a diagonal frame the length of a facade modelled as one IfcColumn, drawn faithfully. Nothing is left to build without a decision: what remains of the milestone are Petru's open decisions below, BIMcollab's paper among them.
  - A window whose IFC states no size: a measured size marked `≈` (#524), or `—` once its type is configured (#481)?
  - A schedule cell typed before sizes were measured: applies to every measured row of its kind (built), or reported as orphaned (#524)?
  - Decided 2026-11-26: door operations follow the IFC4.3 specification. REVOLVING_VERTICAL (#522) is drawn as one leaf pivoting about a vertical axis in its middle; REVOLVING keeps the four-leaf drum; SWING_FIXED_* and DOUBLE_DOOR_SINGLE_SWING_OPPOSITE_* follow the enum's figures (see the pull request's audit table).
  - Decided 2026-12-18: BIMcollab, whose two plans stacked need 583 mm of height where A1 has 524, goes on A1 with one plan per sheet at 1:100 (8 A1 sheets instead of 6 A0).
  - Printed captions and number formats: the project's language (engine today) or the interface language (app today) (#534)?
  - Door handedness in Bonsai models: a door or window carrying its own 2D plan symbol is now drawn from it (#903, #905), so Bonsai's own hand is kept; doors without one still get the generated symbol.
- **Milestone 2, decided 2026-12-18.** Two goals, worked in this order:
  1. *Heavy and federated models stay fast*. The reported cases are closed: sheets that never finished with two models open (#863, confirmed fixed by the reporter on 15 December) and the stutter after a large model (#913). What is left is the time a large set takes to draw: on the reporter's mapped model the whole set still took 3:17 (#913). The next step is to measure where that time goes on the large models we hold, and set a target from it.
  2. *CAD-ready DXF an office can issue as its own*. The reported cases are closed: layers by pen or element, model units 1:1 and millimetres (#831, #1055, #1078). The next step is to issue a full set to DXF from each of the ten models, open it as an office would, and list what still needs hand work.
  Also decided with it, from the ten-model reprints: BIMcollab's set goes on A1 with one plan per sheet at 1:100, and a floor much smaller than the building gets a slot sized to its plan (drawings stay aligned within a sheet, not across the set).
- **Later, listed and not started:**
  - *Every view annotated*: tags on elevations and sections (#1028) and foundations shown on the plans that need them (#1031).
  - *A set that fits its paper*, beyond the two reprint fixes above.
  - *Drawing quality checked by a machine*: one quality check the app, the command line and MCP all run (#994), and an acceptance set that runs in CI on committed models.
- **Every written rule enforced by a check, or rewritten** (#563). Done: the ruleset, the house-rules ratchet, the wired gates, one PR per area, the licence header, unique ids, fixture skips. Left: see the last comment on #563.

## Parked until a user asks

- **Country drawing practice and permit packs** (#799). On main: Romania (PAC, STAS / ISO 128), Norway (byggesak), Germany (Bauantrag per Land, DIN / ISO 128). Parked: United Kingdom (#549), Germany DIN 1356-1 (#550), Switzerland (#551), Netherlands (#552). Every pack stays optional.
- **Drawings from more than IFC** (#172). On main: DXF underlays, the surveyor's DXF and LandXML contours on the site plan, IFCX read as IFC, a title block for formats without IFC data. Parked: point clouds to survey drawings (#181, #207), glTF with user levels and a 3D view (#183, #208), the remaining IFCX unit and anchor warnings, an Autodesk connector.
- **DWG export and plot styles** (#52). Deferred on 26 October: the ODA libraries are commercial and need the maintainer's go; DXF covers the exchange today.
- **A community link in the help menu** (#455). Waits until a community place exists.
- **Checks an office defines itself** in the list of what is missing, such as a north arrow on every plan (#24). Out of scope for now.

## Waiting on someone else

- **The vite / rolldown pin** (#201). Lift it when a newer rolldown keeps `__tla` on forwarding chunks; the Viewer production build job is the test. Dependabot's ignores go with it.
- **Publishing the CLI and MCP server to npm** (#422). Prepared, not published: publishing needs the maintainer's go.
