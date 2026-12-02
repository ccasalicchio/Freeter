---
"freeter": minor
---

MCP server improvements for AI clients: responses declare UTF-8 (accented names no longer garble in PowerShell clients); moving or resizing a widget onto another one is refused with the widget's name, and the new freeter_set_layout rearranges a whole tab in one step; freeter_create_widget can place the widget directly; freeter_list_widgets can include every widget's settings in one call (secrets stay masked); icon ids are checked, and freeter_list_glyphs lists them; freeter_backup_now works even with AI actions off and always writes a new file instead of replacing a backup.
