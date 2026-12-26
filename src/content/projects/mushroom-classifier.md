---
title: "Edible or deadly? A mushroom classifier experiment"
context: "Machine learning course project with a partner, fall 2026"
category: software
order: 1
result:
  value: "+14 points"
  label: "more poisonous photos caught"
tools: ["Python", "PyTorch", "Pandas"]
links:
  - label: "Code"
    url: https://github.com/Giltson1/canthiskillme-
  - label: "Poster (PDF)"
    url: https://github.com/Giltson1/canthiskillme-/blob/main/poster/poster.pdf
---

Is it safer to train a model to say “poisonous” directly, or to name the species and look it up? We trained the same ResNet-18 both ways on 36,393 expert-labeled photos, with three runs each.

Naming the species first caught 76.7% of poisonous test photos. The direct model caught 62.4%, with about the same number of false alarms.
