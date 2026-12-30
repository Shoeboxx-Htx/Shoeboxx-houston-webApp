import StorefrontLayout from "@/app/(storefront)/layout";
import NotFound from "@/app/(storefront)/not-found";

/** Addresses that match no page at all get the same branded 404 as the shop. */
export default function RootNotFound() {
  return (
    <StorefrontLayout>
      <NotFound />
    </StorefrontLayout>
  );
}
