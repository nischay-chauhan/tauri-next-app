"use client";

import { useState } from "react";

export function usePagination<T>(items: T[], defaultSize = 15) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultSize);

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const visibleItems = items.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  function changePageSize(size: number) {
    setPageSize(size);
    setPage(1);
  }

  return {
    page: safePage,
    pageSize,
    totalItems: items.length,
    visibleItems,
    setPage,
    changePageSize,
  };
}
