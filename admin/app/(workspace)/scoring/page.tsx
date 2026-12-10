"use client";

import { SubmissionGallery } from "../../../components/submission-gallery";
import { ClientWorkflowView } from "../../../components/client-workflow";
import { useWorkspaceProfile } from "../../../components/shell";

export default function Scoring() { return useWorkspaceProfile()?.clientWorkflow ? <ClientWorkflowView view="judge" /> : <SubmissionGallery scoring />; }
