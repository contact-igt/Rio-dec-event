"use client";

import { SubmissionGallery } from "../../../components/submission-gallery";
import { ClientWorkflowView } from "../../../components/client-workflow";
import { useWorkspaceProfile } from "../../../components/shell";

export default function Scoring() {
  const profile = useWorkspaceProfile();
  return profile?.weeklyScoring ? <SubmissionGallery /> : profile?.clientWorkflow ? <ClientWorkflowView view="judge" /> : <SubmissionGallery scoring />;
}
