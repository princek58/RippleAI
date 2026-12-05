import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

export const itemsApi = createApi({
  reducerPath: 'itemsApi',
  baseQuery: fetchBaseQuery({ baseUrl: '/api' }),
  endpoints: (builder) => ({
    getItems: builder.query({
      query: () => '/items',
    }),
    getItemById: builder.query({
      query: (id) => `/items/${id}`,
    }),
  }),
});

export const { useGetItemsQuery, useGetItemByIdQuery } = itemsApi;
