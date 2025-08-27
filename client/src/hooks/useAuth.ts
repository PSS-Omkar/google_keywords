import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

export function useAuth() {
  const { data: user, isLoading, error, isFetching, refetch } = useQuery({
    queryKey: ["/api/auth/user"],
    retry: (failureCount, error: any) => {
      // Don't retry on 401 Unauthorized - user is not authenticated
      if (error?.message?.includes('401')) {
        // Clear stored auth on 401
        localStorage.removeItem('basicAuth');
        return false;
      }
      // Only retry once on other errors
      return failureCount < 1;
    },
    staleTime: 5 * 60 * 1000, // Consider data fresh for 5 minutes
    refetchOnWindowFocus: false, // Prevent unnecessary refetches
    refetchOnReconnect: true, // Refetch when reconnecting
    throwOnError: false, // Don't throw on 401 errors
    enabled: !!localStorage.getItem('basicAuth'), // Only run if we have stored credentials
  });

  // Check for stored credentials on mount
  useEffect(() => {
    const hasStoredAuth = localStorage.getItem('basicAuth');
    if (hasStoredAuth && !user && !isLoading) {
      refetch();
    }
  }, [user, isLoading, refetch]);

  // Consider loading only during initial load
  const isActuallyLoading = isLoading && user === undefined;

  // User is authenticated if we have user data and no 401 error
  const isAuthenticated = !!user && !error?.message?.includes('401');

  const logout = () => {
    localStorage.removeItem('basicAuth');
    window.location.href = '/';
  };

  return {
    user,
    isLoading: isActuallyLoading,
    isAuthenticated,
    error,
    logout,
  };
}
