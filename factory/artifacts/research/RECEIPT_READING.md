# Reading restaurant receipts for Itemize

Date: 2026-12-25. Priority set by the user: lowest cost. Expected use: one person and friends.

## Executive summary

Use the phone's own camera to take the photo, then send it to a low-cost vision model. Start by testing Claude Haiku 5.5 and GPT-6 Luna on the same receipts and keep the better one. Both cost $0.10 per million input tokens and $0.50 per million output tokens [1][2]. The estimate below puts one read at about $0.002, or about $0.06 for 30 receipts a month.

Apple's text reader is free and runs on the phone, but it is a native app framework [3]. No supported way was found for a web page in Safari to call it. Using it would mean building an iPhone app, or asking each payer to set up a Shortcut.

Whichever reader is used, do not trust its own confidence score. Fixed code should check the arithmetic and decide when to ask the payer.

## Scope and method

Compared: Apple's on-device reader, in-browser text readers, Claude, OpenAI, Gemini, and dedicated receipt services. Vendor documentation was used for prices and features, and published tests for accuracy. No receipts were read as part of this research, so there is no accuracy figure for Itemize yet.

## Finding 1: The camera is free, but Apple's reader is out of reach for a web app

A web page can open the phone camera to take a photo at no cost. Turning the photo into line items is a separate step.

Apple's Vision framework can read a document and its tables from iOS 26 onward [3], and Apple says its vision features run on the device [4]. It is available to native apps. The closest web equivalent, the Shape Detection API, was reported as still behind a feature flag in iOS 26, and the WebKit bug about it remains open [5].

Workarounds exist but suit a web app poorly:

- **Shortcuts** has an "Extract Text from Image" action [6]. Each payer would have to install a shortcut, and it only covers Apple devices. Sending its text to a web app was not verified.
- **Copying text by hand** from a photo adds steps to the part that most needs to feel smooth.

Both also return text, not a bill. Something must still work out which price belongs to which item, and what is tax, a fee or a tip.

## Finding 2: Free in-browser readers exist, but add work

PaddleOCR and Tesseract can run in a browser with no charge per receipt. On one receipt benchmark, character error was about 20% for PaddleOCR and 33% for Tesseract [7]. That test was not run in a browser or on phone photos. Another guide warns that blurry phone photos read poorly with Tesseract [8].

These also return text and positions, not labelled items. They are a possible later addition for showing where each value sits on the photo.

## Finding 3: Low-cost AI models cost a fraction of a cent

| Option | Published price | Approximate cost per receipt | Notes |
|---|---|---|---|
| Claude Haiku 5.5 | $0.10 in / $0.50 out per 1M tokens [1] | $0.002 (estimate) | Reads photos, returns set fields |
| GPT-6 Luna | $0.10 in / $0.50 out per 1M tokens [2] | Similar (estimate) | Image token count not confirmed |
| Gemini 3.1 Flash-Lite | Free tier; paid input $0.25 per 1M tokens [9] | $0 on free tier | Free-tier data is used to improve Google's products [9] |
| Azure receipt model | $10 per 1,000 pages [10] | $0.01 | Has a limited free tier |
| AWS Textract | $0.01 per page [11] | $0.01 | 100 free pages a month for 3 months |
| Google Document AI | $0.10 per document up to 10 pages [12] | $0.10 | |
| Veryfi | $0.08 per receipt, $500 monthly minimum [13] | $500 a month minimum | Structured receipts not on the free plan |
| Mindee | From 44 a month, billed yearly [14] | Subscription | Currency not shown in the source text |

**How the Haiku estimate works.** The largest image costs 4,784 tokens [15]. Assuming 2,000 tokens of instructions and 2,500 tokens of output, the cost is 6,784 x $0.10/1M + 2,500 x $0.50/1M = $0.0019. The instruction and output sizes are assumptions to be replaced by measurements.

## Finding 4: Published accuracy does not settle the choice

The most relevant test compared AWS Textract with Claude Haiku 4.5, an older model, on Indonesian receipts [16]:

| Method, 100 test receipts | Line items (strict F1) | Whole receipt fully right |
|---|---|---|
| Textract alone | 0.786 | 53% |
| Haiku 4.5, photo only | 0.732 | 38% |
| Haiku 4.5, photo plus Textract text | 0.844 | 61% |

On 800 receipts the combined method got 63.0% fully right, against 54.9% for Textract alone. The author warns that identical runs varied by one to two points and that some reference answers were wrong.

This says that reading a photo is not reliably perfect with any method, and that adding a text reader can help. It does not predict how Haiku 5.5 or GPT-6 Luna will do on US restaurant receipts. No test of either on receipts was found.

## Finding 5: Arithmetic is a better warning than the model's confidence

A 2026 paper on financial documents found model confidence signals "unreliable", only weakly tracking whether a field was right. Combining them with text matching and validation did much better [17]. Only its abstract was available for this report.

In the receipt test above, accepting everything was right 85.0% of the time. Accepting only receipts whose amounts agreed raised that to 93.3%, while still accepting 89% of them [16]. These figures cover header amounts, not every line item.

Arithmetic cannot catch everything. Two errors can cancel out, a name can be wrong beside a right price, and a missed $0 item changes nothing.

## Finding 6: Locations and privacy

Claude can return positions, but its documentation calls them approximate [15]. OpenAI also lists precise location as a weakness [18]. The first version should show the photo beside the lines, with exact highlighting added later if needed.

Anthropic deletes API inputs and outputs within 30 days by default, with exceptions [19], and does not train on uploaded images [15]. OpenAI does not train on API data by default and keeps abuse-monitoring logs for up to 30 days [20]. The Gemini free tier is the exception, so it is a poor fit for friends' receipts.

## Recommended design

1. The payer takes a photo with the phone camera.
2. The page shrinks the photo and sends it to the Itemize server. The API key stays on the server.
3. The model returns set fields: items, quantities, prices, discounts, fees, taxes, tip and printed totals. It must mark anything unreadable instead of guessing.
4. Fixed code checks that items add up to the subtotal, and that everything adds up to the total.
5. If the checks pass, the payer glances over the list and confirms. If not, a second read runs, and any line where the two disagree is highlighted.
6. If it still fails, the payer fixes the line or types it in.

Set a monthly spending limit with the provider and a daily scan limit in Itemize.

## Test plan

1. Collect 20 of your own receipts: clear, crumpled, long, dim, with a handwritten tip, with automatic gratuity, and with more than one tax.
2. Cover card digits and names. Write down the right answer for each.
3. Run Claude Haiku 5.5 and GPT-6 Luna on all 20, twice each.
4. Record: receipts fully right, wrong lines, missing or invented lines, **wrong results that passed the checks**, time, and actual cost.
5. Choose the model with the fewest wrong results that passed the checks. Break ties on speed.
6. If neither is good enough, try a stronger model on failed receipts only, then add a text reader.

Twenty receipts is enough to choose a starting model. It is too few to publish an accuracy claim.

## Test results: Gemini 3.1 Flash-Lite, free tier (2026-12-26)

20 public US restaurant receipts, first read scored. 19 came from one run; receipt 1154 timed out in that run and was scored on its own afterwards.

| Result | Receipts |
|---|---|
| Fully correct | 15 |
| Wrong, but the app flagged it | 3 (1099, 1151, 1162) |
| Counted as a silent mistake | 2 (1056, 1112) |

- **The strict bar of zero was not met.** Neither silent mistake changes what anyone owes. On 1056 the total was cut off and the reader filled in the right amount instead of leaving it blank. On 1112 it filed a resort tax as a fee, which splits the same way.
- **On 1099 and 1162 prices slid down one line,** so most lines were wrong. The add-up check caught both. Both reads gave the same answer, so a second read by the same model would not have helped.
- **Speed:** most reads took 2 to 8 seconds, but some hit the 30-second timeout and one was rate limited (429). A second full run was stopped partway because of this.
- Claude Haiku 5.5 and GPT-6 Luna have not been tested.

## Limitations

- Costs per receipt are estimates, and speed was not measured.
- Some facts come from search summaries of the source: [3], [4], [6], [7], [8] and [9].
- The accuracy test in [16] is one author's work on receipts from another country, using an older model.
- "No supported way" for Safari to use Apple's reader reflects what was found, not a statement from Apple.

## Sources

1. Claude Haiku 5.5 overview: https://platform.claude.com/docs/en/models/haiku-5-5/overview
2. OpenAI API pricing: https://developers.openai.com/api/docs/pricing
3. Apple, RecognizeDocumentsRequest: https://developer.apple.com/documentation/vision/recognizedocumentsrequest.md
4. Apple, WWDC25 session 272: https://developer.apple.com/videos/play/wwdc2025/272/
5. WebKit bug 281848: https://bugs.webkit.org/show_bug.cgi?id=281848
6. Extract Text from Image: https://matthewcassinelli.com/actions/extract-text-from-image/
7. Tesseract vs PaddleOCR on receipts: https://imagetotable.ai/references/tesseract-vs-paddleocr-receipt-benchmark
8. OCR in the browser: https://dev.to/omermirza09/run-ocr-100-in-the-browser-images-scanned-pdfs-to-text-no-server-48lm
9. Gemini API pricing: https://ai.google.dev/gemini-api/docs/pricing
10. Azure retail prices API, East US, "S0 Pre-built Pages": https://prices.azure.com/api/retail/prices
11. AWS Textract pricing: https://aws.amazon.com/textract/pricing/
12. Google Document AI pricing: https://cloud.google.com/document-ai/pricing
13. Veryfi pricing: https://www.veryfi.com/pricing/
14. Mindee pricing: https://www.mindee.com/pricing
15. Claude vision guide: https://platform.claude.com/docs/en/build-with-claude/vision
16. Receipt extraction on AWS: https://github.com/AgvanTsydypov/receipt-extraction-aws
17. Perception, Layout, and Validation: https://arxiv.org/abs/2609.20110
18. OpenAI vision guide: https://developers.openai.com/api/docs/guides/images-vision
19. Anthropic data retention: https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data
20. OpenAI data controls: https://developers.openai.com/api/docs/guides/your-data
