'use strict';
/*
  THE SERVER MECHANICS PACKAGE'S LOOK IN THORNSWOOD'S COLOURS, FOR EVERY PAGE
  OF OURS (Patrick, 16 Dec 2026: "we wanted their dynamic panels not our
  shitty UI theme", "our panels that we made should still be in their look,
  theme, and style", and then "let's keep their styling and formatting all
  except the colors": every colour of theirs becomes one of ours, and
  nothing else of theirs changes).

  The bought package draws its admin panels in React with SCSS
  (skymp5-front/src/features/gameMenu in the package). Our pages are plain
  JavaScript in the game's browser with nothing built, so the package's SCSS
  is here compiled to plain CSS by hand: the same selectors, sizes, spacing,
  borders, radii and layout, rule for rule, from these files of the package,
  in this order:
    MechanicsPanel.scss        the op-* look: tabs, result line, lists,
                               fields, tables, the custom select
    FishingSettings.scss       the fishing settings tables
    DungeonPanels.scss         the dungeon catalogue and its themes and loot
    PanelSelect.scss           the custom select inside the item damage and
                               recipe panels
    CraftingEditorPanel.scss   the recipe editor (ce-*)
    EquipmentBalancePanel.scss the item damage editor (eb-*)
  Every colour in them is a custom property (--tw-*) set in PALETTE below to
  Thornswood's own colours, the K panel's (thornswood-skills.js) and the old
  Esc menu's. The package's colour each one stands for is beside it, so a
  page drawn in the op-* look takes our colours by using the same names.

  WHAT IS OURS, because the package does not ship it (it mounts its panels
  "inside the server menu" of the game it came from, which is not in the
  package):
    HOST    the window round the panels (#ts-menu .panel, with the title,
            the status line and the Close buttons), and the plain buttons,
            boxes and lists inside .op-root, which the package's server menu
            styled for it and our page's reset (skymp5-front's main.scss takes
            margins, padding, borders and backgrounds off every element)
            would otherwise leave bare. Each size is one the package uses:
            .op-refresh's for a button, .op-search's for a box.
    OFFICE  the Office tab's cards and rows (.op-office), drawn with the
            sizes of .op-fields-grid, .op-list-item, .op-hint and .op-refresh.
    PAGES   every other page of ours, in the same look: the op-* classes
            again without .op-root in front, for any page's own markup, and
            the scrollbars of the whole page.

  No text in this file is under 12 pixels, the floor every page of ours
  keeps (#4474). Where the package's own rule is 11 pixels, it is 12 here,
  and the panels grow to fit (Patrick, 16 Dec 2026: "Raise to 12px",
  everywhere, the package's own panels included). That and the colours are
  the only changes to the package's rules.

  THE CONTRACT: window.thornswoodPackageTheme = { css, apply() }. apply()
  puts the one stylesheet in the page once (style#ts-package-theme). This
  file calls it as it loads, from index.html's head straight after the
  bridge; any page may call it again before it draws, and the Esc menu does.
*/
(function () {
  if (window.thornswoodPackageTheme) { return; }

  /*
    Thornswood's colours, by name. The package's colour each replaced is in
    the comment: the op-* panels are blue and gold on near black, the recipe
    and item damage panels brown and gold.
  */
  var PALETTE = [
    ':root{',
    '  --tw-veil:rgba(0,0,0,.6);',                    // the dim behind the window (ours)
    '  --tw-ground-deep:rgba(11,10,8,.96);',           // #0b1017, #11151b: the window and a select's open list
    '  --tw-shadow:rgba(0,0,0,.7);',                   // rgba(0,0,0,0.72), #000b
    '  --tw-text:#d9cfb4;',                            // #d8e3ef, #b9c8d8, #e9dfc7
    '  --tw-text-bright:#f6e9c8;',                     // #fff, #eaf2fa
    '  --tw-text-muted:rgba(217,207,180,.75);',        // #8fa6bd, #bfb49c
    '  --tw-text-dim:rgba(217,207,180,.6);',           // #6f8398, #a99f8a
    '  --tw-text-faint:rgba(217,207,180,.45);',        // #7b8b9b, #55677a
    '  --tw-mono:rgba(217,207,180,.8);',               // #9bb0c4
    '  --tw-accent:#e9d19b;',                          // #ffd68a, #d9ba78, #e9c98d
    '  --tw-accent-line:rgba(198,170,109,.55);',       // rgba(255,214,138,.35/.48), #c7a76a, #867044
    '  --tw-accent-soft:rgba(201,162,75,.14);',        // rgba(255,214,138,.07/.08/.1), #6a532555, #6a532544
    '  --tw-focus:#e9d19b;',                           // rgba(255,214,138,.5/.55)
    '  --tw-link:#e9d19b;',                            // #9ad4ff
    '  --tw-button-line:rgba(198,170,109,.55);',       // rgba(154,212,255,.25/.3)
    '  --tw-hover:rgba(198,170,109,.14);',             // rgba(154,212,255,.1)
    '  --tw-hover-soft:rgba(198,170,109,.08);',        // rgba(154,212,255,.06/.08)
    '  --tw-line:rgba(198,170,109,.22);',              // rgba(154,212,255,.18/.15), #8c775044
    '  --tw-line-soft:rgba(198,170,109,.14);',         // rgba(154,212,255,.12)
    '  --tw-line-faint:rgba(198,170,109,.08);',        // rgba(154,212,255,.07)
    '  --tw-card:rgba(0,0,0,.22);',                    // rgba(8,14,21,.35)
    '  --tw-field:rgba(0,0,0,.25);',                   // rgba(10,18,26,.7), #191a1de8, #191a1dd9
    '  --tw-field-strong:rgba(0,0,0,.45);',            // rgba(10,18,26,.88), #191a1d
    '  --tw-field-line:rgba(198,170,109,.42);',        // rgba(154,212,255,.2), #8c775055
    '  --tw-off:rgba(217,207,180,.35);',               // #55606c
    '  --tw-ok:#9fcf92;',                              // #66dd66, #8caa65
    '  --tw-ok-text:#9fcf92;',                         // #b8d794
    '  --tw-ok-soft:rgba(159,207,146,.08);',           // rgba(102,221,102,.08)
    '  --tw-bad:#e9a27a;',                             // #ff6666, #d18756
    '  --tw-bad-text:#f6c9b0;',                        // #f3b392
    '  --tw-bad-soft:rgba(233,162,122,.08);',          // rgba(255,102,102,.08)
    '}'
  ];

  var HOST = [
    // The Esc menu's window: the ground and shadow of the package's .op-select-options, its line.
    '#ts-menu{position:fixed;inset:0;z-index:2147483000;display:none;background:var(--tw-veil);',
    '  font-family:"Segoe UI",Tahoma,Arial,sans-serif;}',
    '#ts-menu.on{display:flex;align-items:center;justify-content:center;}',
    '#ts-menu .panel{width:1180px;max-width:calc(100vw - 48px);height:calc(100vh - 96px);max-height:860px;',
    '  padding:18px 22px;background:var(--tw-ground-deep);border:1px solid var(--tw-line);',
    '  box-shadow:0 12px 28px var(--tw-shadow);overflow:hidden;}',
    '#ts-menu .panel > h2{margin:0;color:var(--tw-accent);font-size:14px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;}',
    '#ts-menu .body{display:flex;flex-direction:column;gap:12px;flex:1;min-height:0;overflow:auto;}',
    '#ts-menu .foot{display:flex;align-items:center;gap:10px;border-top:1px solid var(--tw-line);padding-top:10px;}',
    '#ts-menu .foot .status{flex:1;color:var(--tw-text-muted);font-size:12px;line-height:1.5;}',
    '#ts-menu .foot .status.ok{color:var(--tw-ok);}',
    '#ts-menu .foot .status.no{color:var(--tw-bad);}',
    '#ts-menu .op-tab .sum{display:block;margin-top:2px;color:var(--tw-text-dim);font-size:12px;letter-spacing:0.04em;text-transform:none;}',
    // Plain controls inside the panels, before the package's rules so each of theirs wins: .op-refresh's and .op-search's sizes.
    '.op-root button{background:transparent;border:1px solid var(--tw-button-line);color:var(--tw-link);padding:5px 12px;',
    '  cursor:pointer;font-size:12px;font-family:inherit;}',
    '.op-root button:hover{background:var(--tw-hover);}',
    '.op-root button:disabled{opacity:0.45;cursor:default;}',
    '.op-root input,.op-root select{background:var(--tw-field);border:1px solid var(--tw-field-line);color:var(--tw-text-bright);',
    '  padding:6px 9px;font-size:12px;font-family:inherit;}',
    '.op-root input:focus,.op-root select:focus{outline:none;border-color:var(--tw-focus);}',
    '.op-root input:disabled{color:var(--tw-text-faint);}',
    '.op-root input[type=checkbox]{padding:0;accent-color:var(--tw-accent);}'
  ];

  // MechanicsPanel.scss, compiled.
  var MECHANICS = [
    '.op-root{display:flex;flex-direction:column;gap:12px;height:100%;min-height:0;color:var(--tw-text);font-size:13px;}',
    '.op-root .op-tabs{display:flex;flex-wrap:wrap;align-items:center;gap:6px;border-bottom:1px solid var(--tw-line);padding-bottom:8px;}',
    '.op-root .op-tab{background:transparent;border:1px solid transparent;color:var(--tw-text-muted);padding:6px 14px;cursor:pointer;letter-spacing:0.08em;text-transform:uppercase;font-size:12px;}',
    '.op-root .op-tab:hover{color:var(--tw-text);}',
    '.op-root .op-tab.active{color:var(--tw-accent);border-color:var(--tw-accent-line);background:var(--tw-accent-soft);}',
    '.op-root .op-refresh{margin-left:auto;background:transparent;border:1px solid var(--tw-button-line);color:var(--tw-link);padding:5px 12px;cursor:pointer;font-size:12px;}',
    '.op-root .op-refresh:hover{background:var(--tw-hover);}',
    '.op-root .op-result{padding:8px 12px;border-left:3px solid;cursor:pointer;}',
    '.op-root .op-result.ok{border-color:var(--tw-ok);background:var(--tw-ok-soft);}',
    '.op-root .op-result.bad{border-color:var(--tw-bad);background:var(--tw-bad-soft);}',
    '.op-root .op-pane{flex:1;min-height:0;overflow:auto;}',
    '.op-root .op-split{display:grid;grid-template-columns:220px 1fr;gap:16px;overflow:hidden;}',
    '.op-root .op-list{display:flex;flex-direction:column;gap:2px;overflow:auto;border-right:1px solid var(--tw-line-soft);padding-right:8px;}',
    '.op-root .op-list-item{display:flex;align-items:center;gap:8px;background:transparent;border:none;border-left:2px solid transparent;color:var(--tw-text);padding:7px 10px;cursor:pointer;text-align:left;}',
    '.op-root .op-list-item:hover{background:var(--tw-hover-soft);}',
    '.op-root .op-list-item.active{border-left-color:var(--tw-accent);background:var(--tw-accent-soft);color:var(--tw-text-bright);}',
    '.op-root .op-list-name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
    '.op-root .op-list-meta{color:var(--tw-text-dim);font-size:12px;}',
    '.op-root .op-dot{width:7px;height:7px;border-radius:50%;flex:none;}',
    '.op-root .op-dot.on{background:var(--tw-ok);}',
    '.op-root .op-dot.off{background:var(--tw-off);}',
    '.op-root .op-new{background:var(--tw-hover-soft);border:1px dashed var(--tw-button-line);color:var(--tw-link);padding:7px;cursor:pointer;margin-bottom:6px;}',
    '.op-root .op-form{display:flex;flex-direction:column;gap:10px;overflow:auto;padding-right:6px;}',
    '.op-root .op-fields-grid{display:grid;grid-template-columns:repeat(2, minmax(230px, 1fr));gap:10px 18px;padding:14px;border:1px solid var(--tw-line-soft);background:var(--tw-card);}',
    '.op-root .op-field-wide{grid-column:1/-1;}',
    '.op-root .op-field{display:flex;align-items:center;gap:10px;}',
    '.op-root .op-field > span{flex:none;width:128px;color:var(--tw-text-muted);}',
    '.op-root .op-field input{flex:1;background:var(--tw-field);border:1px solid var(--tw-field-line);color:var(--tw-text-bright);padding:6px 9px;}',
    '.op-root .op-field input:focus{outline:none;border-color:var(--tw-focus);}',
    '.op-root .op-field input:disabled{color:var(--tw-text-faint);}',
    '.op-root .op-searchbar{display:flex;align-items:center;gap:8px;margin-bottom:8px;}',
    '.op-root .op-search{flex:1;min-width:0;background:var(--tw-field);border:1px solid var(--tw-field-line);color:var(--tw-text-bright);padding:6px 9px;font-size:12px;}',
    '.op-root .op-search::placeholder{color:var(--tw-text-faint);}',
    '.op-root .op-search:focus{outline:none;border-color:var(--tw-focus);}',
    '.op-root .op-clear{flex:none;background:none;border:none;color:var(--tw-text-muted);cursor:pointer;font-size:16px;line-height:1;padding:0 4px;}',
    '.op-root .op-clear:hover{color:var(--tw-bad);}',
    '.op-root .op-searchbar .op-hint{flex:none;white-space:nowrap;}',
    '.op-root .op-table{width:100%;border-collapse:collapse;}',
    '.op-root .op-table th{text-align:left;color:var(--tw-text-dim);font-weight:400;font-size:12px;text-transform:uppercase;letter-spacing:0.06em;padding:6px 8px;border-bottom:1px solid var(--tw-line);}',
    '.op-root .op-table td{padding:7px 8px;border-bottom:1px solid var(--tw-line-faint);vertical-align:middle;}',
    '.op-root .op-actions{display:flex;gap:5px;align-items:center;flex-wrap:wrap;}',
    '.op-root .op-custom-select{position:relative;z-index:1;min-width:150px;}',
    '.op-root .op-custom-select.open{z-index:80;}',
    '.op-root .op-select-trigger{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:29px;padding:4px 9px;background:var(--tw-field-strong);border:1px solid var(--tw-button-line);color:var(--tw-link);font-size:12px;cursor:pointer;}',
    '.op-root .op-select-trigger:hover{border-color:var(--tw-focus);color:var(--tw-accent);}',
    '.op-root .op-select-arrow{color:var(--tw-accent);}',
    '.op-root .op-select-options{position:absolute;top:calc(100% - 1px);right:0;left:0;z-index:90;max-height:210px;overflow-y:auto;border:1px solid var(--tw-accent-line);background:var(--tw-ground-deep);box-shadow:0 12px 28px var(--tw-shadow);}',
    '.op-root .op-select-options button{display:block;width:100%;padding:8px 10px;overflow:hidden;border:0;background:transparent;color:var(--tw-text);font-size:12px;text-align:left;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;}',
    '.op-root .op-select-options button:hover,.op-root .op-select-options button.active{color:var(--tw-accent);background:var(--tw-accent-soft);}',
    '.op-root .op-mono{font-family:ui-monospace, Consolas, monospace;font-size:12px;color:var(--tw-mono);}',
    '.op-root .op-empty{color:var(--tw-text-dim);padding:10px 4px;}',
    '.op-root .op-hint{color:var(--tw-text-muted);font-size:12px;line-height:1.5;}',
    '.op-root .op-hint strong{color:var(--tw-accent);}',
    '.op-root .op-hint code{color:var(--tw-link);}',
    '.op-root .op-form-actions,.op-root .op-adder{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding-top:6px;}'
  ];

  // FishingSettings.scss, compiled.
  var FISHING = [
    '.op-root .op-fishing-settings h3{margin:16px 0 8px;color:var(--tw-accent);font-size:14px;font-weight:600;}',
    '.op-root .op-fishing-settings .op-table input{width:76px;}',
    '.op-root .op-fishing-settings .op-custom-select{min-width:100px;}',
    '.op-root .op-fishing-rates{display:grid;grid-template-columns:repeat(auto-fit, minmax(240px, 1fr));gap:8px 16px;}',
    '.op-root .op-fishing-rates label{display:grid;grid-template-columns:1fr 76px;align-items:center;gap:8px;}',
    '.op-root .op-fishing-rates input{width:100%;box-sizing:border-box;}'
  ];

  // DungeonPanels.scss, compiled.
  var DUNGEONS = [
    '.op-root .op-dungeon-pane{display:flex;flex-direction:column;gap:10px;}',
    '.op-root .op-dungeon-body{flex:1;min-height:150px;}',
    '.op-root .op-dungeon-meta{display:block;margin-top:4px;color:var(--tw-text-muted);}',
    '.op-root .op-dungeon-pagination{display:flex;align-items:center;justify-content:center;gap:14px;}',
    '.op-root .op-dungeon-bulk{display:flex;flex-wrap:wrap;align-items:center;gap:8px;}',
    '.op-root .op-dungeon-bulk label{display:flex;align-items:center;gap:6px;}',
    '.op-root .op-dungeon-bulk input{width:70px;}',
    '.op-root .op-dungeon-validation{display:flex;flex-wrap:wrap;gap:8px;}',
    '.op-root .op-dungeon-validation .op-hint{flex-basis:100%;}',
    '.op-theme-monsters{display:grid;grid-template-columns:repeat(2, minmax(180px, 1fr));gap:8px;max-height:300px;overflow-y:auto;margin:12px 0;}',
    '.op-theme-monsters label{display:flex;align-items:center;gap:6px;}',
    '.op-theme-monsters small{opacity:.65;}',
    '.op-loot-profile{margin:12px 0;padding:12px;border:1px solid var(--tw-accent-line);}',
    '.op-loot-profile label{display:inline-flex;gap:6px;margin:4px 10px 4px 0;align-items:center;}',
    '.op-loot-profile input{width:110px;}',
    '.op-loot-row{display:flex;flex-wrap:wrap;align-items:center;margin:8px 0;}',
    '.op-loot-probability{flex-basis:100%;}',
    '.op-new-loot-tier{margin:12px 0;padding:10px;border:1px solid var(--tw-accent-line);}'
  ];

  // PanelSelect.scss, compiled.
  var SELECT = [
    '.equipment-balance .op-custom-select,.crafting-editor .op-custom-select{position:relative;z-index:1;min-width:150px;max-width:100%;}',
    '.equipment-balance .op-custom-select.open,.crafting-editor .op-custom-select.open{z-index:80;}',
    '.equipment-balance .op-custom-select .op-select-trigger,.crafting-editor .op-custom-select .op-select-trigger{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:34px;box-sizing:border-box;padding:9px 10px;border:1px solid var(--tw-field-line);border-radius:4px;background:var(--tw-field-strong);color:var(--tw-text);font:inherit;cursor:pointer;text-align:left;}',
    '.equipment-balance .op-custom-select .op-select-trigger > span:first-child,.crafting-editor .op-custom-select .op-select-trigger > span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
    '.equipment-balance .op-custom-select .op-select-trigger:hover,.crafting-editor .op-custom-select .op-select-trigger:hover{border-color:var(--tw-accent-line);}',
    '.equipment-balance .op-custom-select .op-select-trigger:disabled,.crafting-editor .op-custom-select .op-select-trigger:disabled{opacity:.45;cursor:default;}',
    '.equipment-balance .op-custom-select .op-select-arrow,.crafting-editor .op-custom-select .op-select-arrow{flex-shrink:0;color:var(--tw-accent);}',
    '.equipment-balance .op-custom-select .op-select-options,.crafting-editor .op-custom-select .op-select-options{position:absolute;top:calc(100% - 1px);left:0;right:0;z-index:90;max-height:210px;overflow-y:auto;border:1px solid var(--tw-accent-line);background:var(--tw-ground-deep);box-shadow:0 12px 28px var(--tw-shadow);}',
    '.equipment-balance .op-custom-select .op-select-options button,.crafting-editor .op-custom-select .op-select-options button{display:block;width:100%;box-sizing:border-box;padding:9px 10px;border:0;border-radius:0;background:transparent;color:var(--tw-text);font:inherit;text-align:left;overflow-wrap:anywhere;cursor:pointer;}',
    '.equipment-balance .op-custom-select .op-select-options button:hover,.equipment-balance .op-custom-select .op-select-options button.active,' +
      '.crafting-editor .op-custom-select .op-select-options button:hover,.crafting-editor .op-custom-select .op-select-options button.active{color:var(--tw-accent);background:var(--tw-accent-soft);}'
  ];

  // CraftingEditorPanel.scss, compiled.
  var CRAFTING = [
    '.crafting-editor{grid-column:1/-1;min-width:0;color:var(--tw-text);}',
    '.crafting-editor p{line-height:1.5;color:var(--tw-text-muted);}',
    '.crafting-editor button,.crafting-editor input,.crafting-editor select{font:inherit;color:inherit;background:var(--tw-field);border:1px solid var(--tw-field-line);padding:9px;border-radius:4px;max-width:100%;}',
    '.crafting-editor button{cursor:pointer;}',
    '.crafting-editor button:hover{border-color:var(--tw-accent-line);}',
    '.crafting-editor button:disabled{opacity:.45;cursor:default;}',
    '.crafting-editor .ce-tabs,.crafting-editor .ce-filters,.crafting-editor .ce-actions{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:14px 0;}',
    '.crafting-editor .ce-tabs [aria-selected=true],.crafting-editor .selected{background:var(--tw-accent-soft);border-color:var(--tw-accent-line);}',
    '.crafting-editor .ce-filters > input{flex:1;min-width:180px;}',
    '.crafting-editor .ce-filters > .op-custom-select{flex:0 1 250px;}',
    '.crafting-editor .ce-ingredient > .op-custom-select{flex:1;min-width:0;}',
    '.crafting-editor .ce-layout{display:grid;grid-template-columns:minmax(220px, .8fr) minmax(340px, 1.5fr);gap:20px;}',
    '.crafting-editor .ce-list,.crafting-editor .ce-editor{max-height:55vh;overflow-y:auto;}',
    '.crafting-editor .ce-list > button{display:block;width:100%;text-align:left;margin:5px 0;}',
    '.crafting-editor small{display:block;overflow-wrap:anywhere;color:var(--tw-text-dim);margin-top:5px;}',
    '.crafting-editor .ce-editor{padding:18px;border:1px solid var(--tw-field-line);border-radius:4px;}',
    '.crafting-editor h3{margin-top:0;}',
    '.crafting-editor h4{margin:18px 0 9px;color:var(--tw-accent);font-weight:500;}',
    '.crafting-editor fieldset{border:0;padding:0;margin:0;min-width:0;}',
    '.crafting-editor .ce-ingredient{display:flex;gap:7px;align-items:center;margin:7px 0;}',
    '.crafting-editor .ce-ingredient > button:first-child,.crafting-editor .ce-ingredient > select{flex:1;text-align:left;min-width:0;overflow-wrap:anywhere;}',
    '.crafting-editor .ce-ingredient > input{width:85px;}',
    '.crafting-editor label > input[type=number],.crafting-editor label > select{display:block;margin-top:7px;}',
    '.crafting-editor .ce-compare{margin-top:18px;padding:0 12px;border:1px solid var(--tw-line);overflow-wrap:anywhere;}',
    '.crafting-editor .ce-picker{padding:12px;border:1px solid var(--tw-accent-line);margin-top:14px;}',
    '.crafting-editor .ce-picker > div{max-height:230px;overflow-y:auto;}',
    '.crafting-editor .ce-picker > div > button{display:block;width:100%;text-align:left;margin-top:5px;}',
    '.crafting-editor .ce-error,.crafting-editor .ce-success{padding:12px;margin:12px 0;border:1px solid var(--tw-bad);color:var(--tw-bad-text);}',
    '.crafting-editor .ce-success{border-color:var(--tw-ok);color:var(--tw-ok-text);}',
    '.crafting-editor details{margin-top:15px;}',
    '.crafting-editor details summary{cursor:pointer;}',
    '@media (max-width: 1050px){.crafting-editor .ce-layout{grid-template-columns:1fr;}}'
  ];

  // EquipmentBalancePanel.scss, compiled.
  var EQUIPMENT = [
    '.equipment-balance{color:var(--tw-text);}',
    '.equipment-balance p{line-height:1.6;color:var(--tw-text-muted);}',
    '.equipment-balance button,.equipment-balance input,.equipment-balance select{font:inherit;color:inherit;background:var(--tw-field);border:1px solid var(--tw-line);padding:10px;border-radius:4px;}',
    '.equipment-balance button{cursor:pointer;}',
    '.equipment-balance button:hover{border-color:var(--tw-accent-line);}',
    '.equipment-balance button:disabled{opacity:.45;cursor:default;}',
    '.equipment-balance .eb-filters{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:18px 0;}',
    '.equipment-balance .eb-filters > input{flex:1;min-width:220px;}',
    '.equipment-balance .eb-filters > .op-custom-select{flex:0 1 250px;}',
    '.equipment-balance .eb-layout{display:grid;grid-template-columns:minmax(250px, 1fr) minmax(260px, 1fr);gap:22px;}',
    '.equipment-balance .eb-list{max-height:54vh;overflow:auto;}',
    '.equipment-balance .eb-list > button{display:grid;grid-template-columns:1fr auto;gap:5px 12px;width:100%;text-align:left;margin-bottom:5px;}',
    '.equipment-balance .eb-list > button strong{font-weight:500;}',
    '.equipment-balance .eb-list > button small{grid-column:1;color:var(--tw-text-dim);overflow-wrap:anywhere;}',
    '.equipment-balance .eb-list > button span{grid-column:2;grid-row:1/3;align-self:center;color:var(--tw-accent);}',
    '.equipment-balance .eb-list > button.selected{background:var(--tw-accent-soft);border-color:var(--tw-accent-line);}',
    '.equipment-balance .eb-list-header{padding:8px 0;color:var(--tw-text-dim);}',
    '.equipment-balance .eb-editor{padding:20px;border:1px solid var(--tw-line);border-radius:4px;align-self:start;}',
    '.equipment-balance .eb-editor h3{margin-top:0;}',
    '.equipment-balance .eb-editor code{overflow-wrap:anywhere;color:var(--tw-text-dim);}',
    '.equipment-balance .eb-editor label{display:block;margin-bottom:8px;}',
    '.equipment-balance .eb-editor input{width:100%;box-sizing:border-box;}',
    '.equipment-balance .eb-editor dl{display:grid;grid-template-columns:1fr auto;gap:12px;}',
    '.equipment-balance .eb-editor dd{color:var(--tw-accent);}',
    '.equipment-balance .eb-actions,.equipment-balance .eb-pages{display:flex;gap:10px;align-items:center;margin-top:16px;flex-wrap:wrap;}',
    '.equipment-balance .eb-error,.equipment-balance .eb-success{margin:12px 0;padding:12px;border:1px solid var(--tw-bad);color:var(--tw-bad-text);}',
    '.equipment-balance .eb-success{border-color:var(--tw-ok);color:var(--tw-ok-text);}',
    '@media (max-width: 1000px){.equipment-balance .eb-layout{grid-template-columns:1fr;}}'
  ];

  // The Office tab and any page of ours drawn in the op-* look (.op-office), from the package's own values.
  var OFFICE = [
    '.op-office{display:grid;gap:10px;}',
    '.op-office .card{padding:14px;border:1px solid var(--tw-line-soft);background:var(--tw-card);}',
    '.op-office .card.mine{border-left:2px solid var(--tw-accent);background:var(--tw-accent-soft);}',
    '.op-office .card .name{display:flex;align-items:baseline;gap:12px;color:var(--tw-accent);font-size:14px;font-weight:600;}',
    '.op-office .card .desc{margin-top:6px;color:var(--tw-text-muted);font-size:12px;line-height:1.5;}',
    '.op-office .card .inn{color:var(--tw-text-dim);padding:10px 4px;}',
    '.op-office .card .guest{display:flex;align-items:center;gap:8px;padding:7px 8px;border-bottom:1px solid var(--tw-line-faint);color:var(--tw-text);}',
    '.op-office .card .guest.wrap{flex-wrap:wrap;}',
    '.op-office .card .guest .who{flex:1;min-width:160px;}',
    '.op-office .card .guest .dim{color:var(--tw-text-dim);font-size:12px;}',
    '.op-office .tag{margin-left:auto;color:var(--tw-accent);border:1px solid var(--tw-accent-line);background:var(--tw-accent-soft);',
    '  padding:2px 8px;font-size:12px;font-weight:400;letter-spacing:0.08em;text-transform:uppercase;}',
    '.op-office .stop{background:transparent;border:1px solid var(--tw-button-line);color:var(--tw-link);padding:5px 12px;cursor:pointer;font-size:12px;}',
    '.op-office .stop:hover{background:var(--tw-hover);}',
    '.op-office input,.op-office select{width:auto;min-width:80px;background:var(--tw-field);border:1px solid var(--tw-field-line);',
    '  color:var(--tw-text-bright);padding:6px 9px;font-size:12px;}',
    '.op-office input::placeholder{color:var(--tw-text-faint);}',
    '.op-office input:focus,.op-office select:focus{outline:none;border-color:var(--tw-focus);}'
  ];

  /*
    EVERY OTHER PAGE OF OURS IN THE SAME LOOK (Patrick, 16 Dec 2026: "redo all
    of our menus with that"). The same values as the package's own rules
    above, without .op-root in front, so any page can wear them on its own
    markup: the window is #ts-menu .panel's, the title its h2's, a tab
    .op-tab's, a button .op-refresh's, a box .op-search's, a card the Office
    tab's, a row in a list .op-list-item's, a line of small print .op-hint's.
    A page keeps its own rules for where things go; what they look like is
    here. The type is the menu's.
  */
  var PAGES = [
    '.op-window{background:var(--tw-ground-deep);border:1px solid var(--tw-line);box-shadow:0 12px 28px var(--tw-shadow);',
    '  color:var(--tw-text);font-family:"Segoe UI",Tahoma,Arial,sans-serif;font-size:13px;line-height:1.4;}',
    '.op-veil{background:var(--tw-veil);font-family:"Segoe UI",Tahoma,Arial,sans-serif;color:var(--tw-text);}',
    '.op-title{margin:0;color:var(--tw-accent);font-size:14px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;}',
    '.op-sub{color:var(--tw-text-dim);font-size:12px;font-weight:400;letter-spacing:0.04em;text-transform:none;}',
    '.op-head{border-bottom:1px solid var(--tw-line);}',
    '.op-foot{border-top:1px solid var(--tw-line);}',
    '.op-section{color:var(--tw-text-dim);font-size:12px;font-weight:400;text-transform:uppercase;letter-spacing:0.06em;',
    '  border-bottom:1px solid var(--tw-line);}',
    '.op-tab{background:transparent;border:1px solid transparent;color:var(--tw-text-muted);cursor:pointer;letter-spacing:0.08em;',
    '  text-transform:uppercase;font-size:12px;font-family:inherit;}',
    '.op-tab:hover{color:var(--tw-text);}',
    '.op-tab.active,.op-tab.on{color:var(--tw-accent);border-color:var(--tw-accent-line);background:var(--tw-accent-soft);}',
    '.op-row{display:block;width:100%;background:transparent;border:none;border-left:2px solid transparent;color:var(--tw-text);',
    '  padding:7px 10px;cursor:pointer;text-align:left;font-family:inherit;}',
    '.op-row:hover{background:var(--tw-hover-soft);}',
    '.op-row.active,.op-row.on{border-left-color:var(--tw-accent);background:var(--tw-accent-soft);color:var(--tw-text-bright);}',
    '.op-meta{color:var(--tw-text-dim);font-size:12px;}',
    '.op-btn{background:transparent;border:1px solid var(--tw-button-line);color:var(--tw-link);padding:5px 12px;cursor:pointer;',
    '  font-size:12px;font-family:inherit;line-height:1.4;text-transform:none;letter-spacing:normal;}',
    '.op-btn:hover{background:var(--tw-hover);}',
    '.op-btn:disabled,.op-btn.off{opacity:0.45;cursor:default;}',
    '.op-btn.primary{color:var(--tw-accent);border-color:var(--tw-accent-line);background:var(--tw-accent-soft);}',
    '.op-btn.primary:hover{background:var(--tw-hover);}',
    '.op-btn.danger{color:var(--tw-bad-text);border-color:var(--tw-bad);background:var(--tw-bad-soft);}',
    '.op-btn:focus-visible,.op-tab:focus-visible,.op-row:focus-visible{outline:2px solid var(--tw-focus);outline-offset:2px;}',
    '.op-input{background:var(--tw-field);border:1px solid var(--tw-field-line);color:var(--tw-text-bright);padding:6px 9px;',
    '  font-size:12px;font-family:inherit;}',
    '.op-input::placeholder{color:var(--tw-text-faint);}',
    '.op-input:focus{outline:none;border-color:var(--tw-focus);}',
    '.op-input:disabled{color:var(--tw-text-faint);}',
    'select.op-input option{background:var(--tw-ground-deep);color:var(--tw-text);}',
    '.op-card{border:1px solid var(--tw-line-soft);background:var(--tw-card);padding:12px 14px;}',
    '.op-card.active,.op-card.on{border-left:2px solid var(--tw-accent);background:var(--tw-accent-soft);}',
    '.op-card.mine{border-left:2px solid var(--tw-ok);background:var(--tw-ok-soft);}',
    '.op-name{color:var(--tw-accent);font-size:14px;font-weight:600;}',
    '.op-desc{color:var(--tw-text-muted);font-size:12px;line-height:1.5;}',
    '.op-tag{color:var(--tw-accent);border:1px solid var(--tw-accent-line);background:var(--tw-accent-soft);padding:2px 8px;',
    '  font-size:12px;font-weight:400;letter-spacing:0.08em;text-transform:uppercase;white-space:nowrap;}',
    '.op-tag.ok{color:var(--tw-ok-text);border-color:var(--tw-ok);background:var(--tw-ok-soft);}',
    '.op-tag.dim{color:var(--tw-text-dim);border-color:var(--tw-line);background:transparent;}',
    '.op-hint{color:var(--tw-text-muted);font-size:12px;line-height:1.5;}',
    '.op-ok{color:var(--tw-ok);}',
    '.op-bad{color:var(--tw-bad);}',
    '.op-strong{color:var(--tw-text-bright);}',
    '.op-gold{color:var(--tw-accent);}',
    '.op-key{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 5px;',
    '  border:1px solid var(--tw-accent-line);border-bottom-width:2px;background:var(--tw-field-strong);font-size:12px;',
    '  letter-spacing:0;line-height:1;color:var(--tw-accent);}',
    // Scrollbars, everywhere in the page: every page of ours is drawn in one document.
    '::-webkit-scrollbar{width:10px;height:10px;}',
    '::-webkit-scrollbar-track{background:var(--tw-card);}',
    '::-webkit-scrollbar-thumb{background:var(--tw-accent-line);border:2px solid transparent;background-clip:padding-box;border-radius:6px;}',
    '::-webkit-scrollbar-thumb:active{background:var(--tw-accent);background-clip:padding-box;}',
    '::-webkit-scrollbar-corner{background:transparent;}'
  ];

  var css = PALETTE.concat(HOST, MECHANICS, FISHING, DUNGEONS, SELECT, CRAFTING, EQUIPMENT, OFFICE, PAGES).join('\n');

  function apply() {
    try {
      if (document.getElementById && document.getElementById('ts-package-theme')) { return true; }
      var style = document.createElement('style');
      style.id = 'ts-package-theme';
      style.textContent = css;
      (document.head || document.body).appendChild(style);
      return true;
    } catch (e) { return false; /* no page to draw on: a page without it draws unstyled, and works */ }
  }

  window.thornswoodPackageTheme = { css: css, apply: apply };
  // In the page from its start (index.html loads this straight after the
  // bridge), so every page, the character choice and the loading screen
  // included, draws in it from its first frame.
  apply();
})();
