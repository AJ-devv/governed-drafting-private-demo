// src/shared/permissions.js

/**
 * Single source of truth for role capabilities.
 * Keep this file small, explicit, and boring.
 *
 * Role hierarchy:
 * viewer < drafter < reviewer < approver
 */
 export function getPermissions(role) {
   const r = role || "viewer";
 
   const isViewer = r === "viewer";
   const isDrafter = r === "drafter";
   const isReviewer = r === "reviewer";
   const isApprover = r === "approver";
 
   return {
     /* =========================
        Workspace access
     ========================= */
     canAccessSanitizer: isDrafter,
     canAccessDrafting: isDrafter,
     canAccessReview: isReviewer || isApprover,
 
     /* =========================
        Drafting (Workspace 2)
     ========================= */
     canEditSanitized: isDrafter,
     canEditDraft: isDrafter,
     canRevertDraft: isDrafter,
 
     /* =========================
        Review (Workspace 3)
     ========================= */
     canAddReviewNote: isReviewer || isApprover,
     canAddChangeRequest: isReviewer || isApprover,
     canResolveChangeRequest: isDrafter,
     canUseReviewChat: isReviewer || isApprover,
 
     /* =========================
        Approval
     ========================= */
     canApprove: isApprover,
 
     /* =========================
        Helpers
     ========================= */
     isReadOnlyViewer: isViewer,
   };
 }
 