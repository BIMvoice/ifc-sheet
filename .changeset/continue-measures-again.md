---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

Continuing an earlier project on a new version of the model measures its automatic dimensions again even when the project kept no model state to compare with: before, they went on printing the old lengths and nothing said so. A project file opened on a newer version of its model is measured again too. The project now keeps the model its dimensions were measured on from the first dimension on, and one undo takes the whole re-measuring back. Dimensions drawn, moved or typed over by hand are not checked, and are now counted, by drawing, with a button that shows them; the command line counts them on each view it measured again.
