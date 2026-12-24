---
title: "Devin SWE-2 Flash Is No Longer Free. Here's What It Costs"
description: "Devin's SWE-2 Flash promotion ended December 4. Check the new Desktop and CLI rates, how quota works and when the SWE-2.1 free offer ends."
answer: "Devin's SWE-2 Flash promotion ended December 4, 2026 at 18:00 UTC. Extra usage in Devin Desktop and CLI now costs $0.10 per million input tokens and $0.50 per million output tokens, with separate cache rates. The standard SWE-2.1 promotion runs through December 8 Pacific time for self-serve Desktop and CLI plans."
date: 2026-12-05
category: coding-agents
keywords: Devin SWE-2 Flash pricing, Devin Desktop token cost, Devin CLI pricing, SWE-2.1 free, Devin extra usage
---

The free **SWE-2 Flash** promotion ended on December 4 at 18:00 UTC. If Flash was your default in Devin Desktop or Devin CLI, check the usage meter before your next long session. Once a free model promotion ends, plan usage applies again. The published per-token rates below are for extra usage after you exhaust your included allowance. [Devin model prices](https://docs.devin.ai/desktop/models) · [Devin Desktop quota guide](https://docs.devin.ai/desktop/accounts/quota)

## What SWE-2 Flash costs now

Devin lists the same extra-usage rates for all three Flash reasoning levels. On a free plan you can select Medium. High and Max require a paid plan. The prices are per **million tokens** in each category. [Devin model prices](https://docs.devin.ai/desktop/models)

| Token category | SWE-2 Flash extra-usage rate |
| --- | ---: |
| Input | $0.10 |
| Output | $0.50 |
| Cache reads | $0.01 |
| Cache writes | $0.125 |

Input and output have different rates. An agent repeatedly reading a lot of code will have a different cost profile from a run that generates a long series of edits and explanations. Cache reads can make repeated project context cheaper when the billing report records those tokens as cache hits. [How prompt caching works](/blog/prompt-caching-explained)

## SWE-2.1 has a separate end date

Devin's standard SWE-2.1 remains free for self-serve Desktop and CLI plans **through December 8, 2026, Pacific time**. Introductory rates apply from December 9 through January 30, 2027, Pacific time. The model page excludes the Ultrafast variant and cloud sessions from this offer. [Devin promotion dates and rates](https://docs.devin.ai/desktop/models)

| SWE-2.1 period | Input per 1M | Output per 1M | Cache reads per 1M |
| --- | ---: | ---: | ---: |
| December 9 through January 30 | $0.50 | $2.50 | $0.05 |
| After January 30 | $2.00 | $10.00 | $0.20 |

If you're using the free window to evaluate SWE-2.1, pick a task you'll repeat after the offer ends. Save a copy of the task scope and the token counts so you can price the same sort of run at the rates that follow the promotion. Check the model selector for the name and pricing your account shows. [Devin model availability](https://docs.devin.ai/desktop/models)

## What a coding session might cost

Suppose one session uses 200,000 input tokens and 30,000 output tokens, with no cache activity. If all of it is billed as extra usage, Flash would cost **$0.035**. Standard SWE-2.1 would cost **$0.175** at its introductory rates and **$0.70** at the subsequent list rates for the same token counts. These estimates multiply the listed rate by the fraction of a million tokens in each category. A real session can use different token counts on each model. [Published rates](https://docs.devin.ai/desktop/models)

For a better comparison, measure a few tasks you actually do, such as adding a unit test or updating a dependency. Record the run totals for input, output and cache separately. An agent may make several model calls during one request from you, so the session total is the useful figure. Compare the cost with whether the model finished the task and how much manual follow-up the patch needed. [How to track LLM token usage](/blog/track-llm-token-usage)

If you hit the limit, a Free account waits for the next reset. Pro, Max and Teams accounts can purchase extra usage to keep working. For a long refactor, check both the daily and weekly allowance before starting. The usage meter shows both budgets and their reset times. [Devin quota and extra usage](https://docs.devin.ai/desktop/accounts/quota)

## Frequently asked questions

### Do the per-token prices also describe how fast I use my quota?

Check Devin's usage meter for your plan's daily and weekly allowance. Devin labels the published token rates as extra-usage pricing and says quota consumption can differ. The meter also shows when your allowance resets. [Devin quota and extra usage](https://docs.devin.ai/desktop/accounts/quota)

### Does the Flash pricing apply to Devin cloud sessions?

The model page lists SWE-2 Flash as available in Devin Desktop and CLI. Cloud sessions have their own model options and billing, including a separate Free mode for eligible Teams users. [Devin model availability](https://docs.devin.ai/desktop/models)

### Does Devin Fusion use a single price for both models?

Devin prices the lead and sidekick separately. If you use Fusion, check both models before applying a rate to the session total. A low-cost sidekick can make some calls cheaper while calls to the lead model use its own rate. [Devin Fusion and pricing](https://docs.devin.ai/desktop/models)
