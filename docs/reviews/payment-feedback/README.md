# Payment save feedback

Follow-up to #198. Successful saves keep their feedback visible for 1.2 seconds, then close over 500ms. Editing, focusing the form, resubmitting or switching methods cancels the pending automatic close. Saving the same value triggers the same feedback. Focus returns to the method control when its active panel closes; reduced motion disables the transition.

PayPal, USDC and Stripe share custom required-field feedback and payment-style error/success notices. Native validation bubbles are replaced by an alert linked to the invalid field. Server-side errors preserve the typed value. A successfully saved Stripe key is cleared from the field.

## Validation

- Typecheck, typography policy, all 1,001 tests and the production build passed. The build used the documented unreachable local database URL.
- Chrome browser checks ran against the real local application and PostgreSQL, using a dedicated development account and synthetic values. No fixture actions were used.
- Verified required/invalid email messages, field focus and association, visible success feedback, intermediate collapse heights, repeated saves, cancellation while editing, method switching, server-side wallet errors, Stripe required-field errors, reduced motion and narrow layouts. See [browser-results.json](browser-results.json).
- [browser-check.mjs](browser-check.mjs) reproduces the browser checks against a local `DEV_LOGIN=true` app. Set `APP_URL` to its loopback URL. It uses an installed `playwright` package or the module URL supplied in `PLAYWRIGHT_MODULE`.

The before images are the prior payment-form component captures with synthetic data. Updated captures show the full local app's custom validation and save feedback.

| View | Before | Custom error |
| --- | --- | --- |
| Desktop | ![Before desktop](before-1440.png) | ![Custom error desktop](error-1440.png) |
| Mobile | ![Before mobile](before-390.png) | ![Custom error mobile](error-390.png) |

![Success remains visible before closing](success-390.png)
