# User workflows

> Planning reference only. Future requirements and technical designs are not implementation approval. See [[20-Approval-Gates]]. Only landing page UI is currently authorized.

```mermaid
flowchart TD
 A[Landing page] --> B{Registered?}
 B -->|No| C[Verify registered contact and fill details]
 B -->|Yes| D[Verify registered contact]
 C --> E[Check age and weekly allowance]
 D --> E
 E --> F{Eligible and slot available?}
 F -->|No| G[Explain issue]
 F -->|Yes| H[Upload two photos]
 H --> I[Validate and finalize]
 I --> J[Confirmation with IDs]
 J --> K[Weekly admin gallery]
 K --> L[AI shortlist at round close]
 L --> M[Human review and approval]
 K --> M
 M --> N[Publish results]
 M --> O[Generate certificate and send secure link]
```
Returning users do not refill personal details. The verification method is pending confirmation. No participant dashboard. Verification and confirmation can be inline or modal on landing page. Admin can switch weeks and select any eligible entry.
