/**
 * Backup actions are only offered by a production deployment. Staging and
 * previews share the repository's production secrets in GitHub, so letting
 * them dispatch would back up or restore production from a test panel.
 */
export function isProductionDeployment(): boolean {
  return process.env.VERCEL_ENV === "production";
}
