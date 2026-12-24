---
title: "Qwen4-35B-A3B Pricing and What to Test Before You Switch"
description: "Compare Alibaba Cloud's Qwen4-35B-A3B token prices by region and find out when to test the hosted API or run the Apache 2.0 weights locally."
answer: "Qwen4-35B-A3B launched on December 4, 2026 with Apache 2.0 weights. Alibaba Cloud Model Studio lists Singapore International at $0.06 per million uncached input tokens and $0.36 per million output tokens. Virginia Global lists $0.057 and $0.339, respectively. Both list $0.003 per million cached input tokens."
date: 2026-12-05
category: api-costs
keywords: Qwen4-35B-A3B pricing, Qwen 4 API cost, Alibaba Cloud Model Studio, Qwen4 local inference, open weights
---

Alibaba's Qwen team released **Qwen4-35B-A3B** on December 4, 2026. It accepts text, images and video, returns text and supports a one-million-token context window. The Apache 2.0 weights give developers two ways to try it. Use Alibaba Cloud Model Studio to measure quality and cost with a few real requests, or run a quantized checkpoint locally to measure the hardware and latency tradeoffs. [December 4 launch announcement](https://huggingface.co/blog/qwen4) · [Qwen model card](https://huggingface.co/Qwen/Qwen4-35B-A3B)

## What the API costs

Alibaba Cloud publishes these pay-as-you-go list prices in **US dollars per million tokens**. The region and deployment scope belong to the Model Studio configuration. Check both before using a rate in your budget. [Official model pricing](https://www.alibabacloud.com/help/en/model-studio/qwen4-35b-a3b)

| Model Studio region and scope | Uncached input | Output | Cached input |
| --- | ---: | ---: | ---: |
| Singapore, International | $0.060 | $0.360 | $0.003 |
| Virginia, Frankfurt, Tokyo or Hong Kong, Global | $0.057 | $0.339 | $0.003 |
| Beijing | $0.057 | $0.339 | $0.003 |

At Singapore list prices, a run with 100,000 uncached input tokens and 10,000 output tokens costs **$0.0096** for those tokens. At the same usage, 1,000 runs cost **$9.60**. Calls made by retries or by additional model turns add to that estimate. Track cost per completed task alongside cost per request so a change in retry rate shows up in the comparison. [Official model pricing](https://www.alibabacloud.com/help/en/model-studio/qwen4-35b-a3b) · [How to track LLM token usage](/blog/track-llm-token-usage)

The cache-hit column applies to input tokens that actually hit the cache. Explicit cache creation has a separate rate. In Singapore it costs $0.075 per million tokens for a five-minute cache or $0.12 per million for a one-hour cache. Estimate savings from observed hits over the lifetime of the cache, especially if a repository index or long document changes frequently. [Official cache rates](https://www.alibabacloud.com/help/en/model-studio/qwen4-35b-a3b) · [How prompt caching works](/blog/prompt-caching-explained)

## Who can use the hosted API?

For pay-as-you-go access, activate Model Studio on an Alibaba Cloud account, choose a region where the model is listed and create a standard Model Studio API key in that region. An authorized account user can create the key. If you use a sub-workspace, check that its administrator has granted access to the model. Keep the endpoint and key paired with the same region. For Beijing, Alibaba documents an additional identity-verification requirement for mainland China services. [Model Studio API key setup](https://www.alibabacloud.com/help/en/model-studio/get-api-key) · [First API call](https://www.alibabacloud.com/help/en/model-studio/first-api-call-to-qwen) · [Account and activation requirements](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/error-code)

The Global price rows describe a deployment scope. If your workload has a data residency requirement, check the documented deployment scope and processing locations before sending real data. For a first comparison, use test inputs you can send to either the hosted service or a local runtime. [Regions and deployment scopes](https://www.alibabacloud.com/help/en/model-studio/regions)

## Test one workload before changing your default model

1. **Pick a task with a clear success condition.** For instance, extract a few fields from a set of screenshots and spot-check each result against a labeled answer. Include difficult examples that already cause retries in your current workflow.
2. **Keep a baseline.** Run the same examples on your current model and Qwen4. Record successful tasks, input and output tokens, wall time and any manual cleanup. If your application requires valid structured output, count an invalid response as a failed attempt even if its text looks right.
3. **Expand the context only when it helps.** Start with the amount of context your application typically sends and add a longer case that needs it. Model Studio publishes separate input and output limits for thinking and non-thinking modes. The overall window constrains what can fit in one request. [Model Studio context limits](https://www.alibabacloud.com/help/en/model-studio/qwen4-35b-a3b) · [How context windows work](/blog/context-window-explained)
4. **Measure local inference on the hardware you already have.** The release includes quantized options and documents support for runtimes such as llama.cpp and MLX. Test the checkpoint with your usual context and concurrency. Record peak memory and elapsed time before sizing hardware. The active parameter count describes the computation per token. Memory also depends on stored weights, numerical precision and runtime buffers. [Hugging Face runtime guide](https://huggingface.co/blog/qwen4#inference-support) · [Qwen model card](https://huggingface.co/Qwen/Qwen4-35B-A3B)

## Frequently asked questions

### Does the model license include free hosted tokens?

Apache 2.0 applies to the downloadable weights. Hosted calls follow the service's billing terms. Alibaba documents a first-activation free quota for eligible models in Singapore under the International scope. Check this specific model in your console before budgeting any free tokens. Use the published pay-as-you-go rates when estimating ongoing cost. [Model license](https://huggingface.co/Qwen/Qwen4-35B-A3B) · [Model Studio free quota rules](https://www.alibabacloud.com/help/en/model-studio/new-free-quota)

### Can I get half-price batch inference in Virginia or Singapore?

The model's capability table lists batch inference and Batch Chat only in Beijing, where the model page advertises half-price batch calls. Check eligibility on the model-specific page because a region's general Batch API availability can differ from what an individual model supports. Use real-time prices in a Virginia or Singapore estimate for this model. [Model-specific capabilities and prices](https://www.alibabacloud.com/help/en/model-studio/qwen4-35b-a3b)

### When does running it locally make sense?

Start with hardware you already have if offline use matters or you need to keep inputs inside your own environment. Compare the same workload on a quantized checkpoint and the hosted API, including quality, wait time and throughput during busy periods. If the local option needs a dedicated machine, include its idle time and upkeep in the comparison. The launch guide lists the available checkpoints and supported runtimes. [Local inference options](https://huggingface.co/blog/qwen4#inference-support)
