---
"@cosyte/astm": minor
---

The profile re-badge code `PROFILE_QUIRK_APPLIED` is now `ASTM_PROFILE_QUIRK_APPLIED`, and the code registries `AMBIGUOUS_CODES`, `FRAME_WARNING_CODES`, `LTP_WARNING_CODES` and `LIVD_WARNING_CODES` are now `ASTM_AMBIGUOUS_CODES`, `ASTM_FRAME_WARNING_CODES`, `ASTM_LTP_WARNING_CODES` and `ASTM_LIVD_WARNING_CODES`, so every code and every registry name carries the `ASTM_` prefix.

What a caller must change: each row below is one change, with what to search your code for. Where an earlier name still works, it is deprecated and is removed in the next minor release.

| Before                                                                             | After                                                                               | Find it in your code              | Earlier name kept?                                              |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------------------- |
| the code `"PROFILE_QUIRK_APPLIED"`, and `ASTM_WARNING_CODES.PROFILE_QUIRK_APPLIED` | `"ASTM_PROFILE_QUIRK_APPLIED"`, and `ASTM_WARNING_CODES.ASTM_PROFILE_QUIRK_APPLIED` | `grep -rnw PROFILE_QUIRK_APPLIED` | No: a code is a string, and it changes for every caller at once |
| `AMBIGUOUS_CODES`                                                                  | `ASTM_AMBIGUOUS_CODES`                                                              | `grep -rnw AMBIGUOUS_CODES`       | Yes, the same object                                            |
| `FRAME_WARNING_CODES`                                                              | `ASTM_FRAME_WARNING_CODES`                                                          | `grep -rnw FRAME_WARNING_CODES`   | Yes, the same object                                            |
| `LTP_WARNING_CODES`                                                                | `ASTM_LTP_WARNING_CODES`                                                            | `grep -rnw LTP_WARNING_CODES`     | Yes, the same object                                            |
| `LIVD_WARNING_CODES`                                                               | `ASTM_LIVD_WARNING_CODES`                                                           | `grep -rnw LIVD_WARNING_CODES`    | Yes, the same object                                            |

A profile still re-badges a warning it expects in the same way: `expected` is set and the original code is on `toleratedCode`. Only the code's string changes, so a check written as `w.code === ASTM_WARNING_CODES.ASTM_PROFILE_QUIRK_APPLIED` or as `w.expected === true` finds the same warnings as before.
