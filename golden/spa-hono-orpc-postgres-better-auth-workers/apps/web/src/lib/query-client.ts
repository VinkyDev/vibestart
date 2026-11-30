import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export const createQueryClient = (staleTime = 0) => {
  const queryClient: QueryClient = new QueryClient({
    defaultOptions: { queries: { staleTime } },
    queryCache: new QueryCache({
      onError: (error) => {
        toast.error(error.message, {
          action: {
            label: "Retry",
            onClick: () => {
              void queryClient.invalidateQueries();
            },
          },
        });
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => {
        toast.error(error.message);
      },
    }),
  });

  return queryClient;
};
