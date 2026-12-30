---
"visual-portfolio": patch
---

Changed how a gallery matches a filter that holds a less-than sign, such as `:contains("a < b")`: it is compared with the text of each item. Every other filter works as before.
