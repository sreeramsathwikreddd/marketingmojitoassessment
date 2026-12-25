-- Prevent duplicate lead rows when the same enquiry submission is retried.
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_submission_id ON leads(submission_id) WHERE submission_id IS NOT NULL;
