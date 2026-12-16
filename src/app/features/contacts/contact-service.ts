import { graphqlRequest } from "@/core/graphql-client";

export interface ContactInput {
  firstName: string;
  lastName?: string | null;
  email: string;
  phone?: string | null;
  company?: string | null;
  jobTitle?: string | null;
  notes?: string | null;
}

export interface Contact extends ContactInput {
  id: string;
  createdAt: string;
  updatedAt: string;
}

const fields = "id firstName lastName email phone company jobTitle notes createdAt updatedAt";
export const contactQueryKey = ["contacts"] as const;
export type ContactSort = "NAME" | "RECENT";
export const contactName = ({ firstName, lastName }: ContactInput) => [firstName, lastName].filter(Boolean).join(" ");

export const contactService = {
  async list(search: string, sort: ContactSort, first: number, after?: string, signal?: AbortSignal) {
    const { myContacts } = await graphqlRequest<{ myContacts: {
      items: Contact[];
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
    } }>(`query MyContacts($search: String, $sort: ContactSort, $first: Int, $after: String) {
      myContacts(search: $search, sort: $sort, first: $first, after: $after) {
        items { ${fields} }
        pageInfo { hasNextPage endCursor }
      }
    }`, { variables: { search, sort, first, after }, signal, operationName: "MyContacts" });
    return myContacts;
  },

  async create(input: ContactInput) {
    const { createContact } = await graphqlRequest<{ createContact: Contact }>(
      `mutation CreateContact($input: CreateContactInput!) { createContact(input: $input) { ${fields} } }`,
      { variables: { input }, operationName: "CreateContact" },
    );
    return createContact;
  },

  async update(id: string, input: ContactInput) {
    const { updateContact } = await graphqlRequest<{ updateContact: Contact }>(
      `mutation UpdateContact($id: ID!, $input: UpdateContactInput!) { updateContact(id: $id, input: $input) { ${fields} } }`,
      { variables: { id, input }, operationName: "UpdateContact" },
    );
    return updateContact;
  },

  async remove(id: string) {
    await graphqlRequest("mutation DeleteContact($id: ID!) { deleteContact(id: $id) }",
      { variables: { id }, operationName: "DeleteContact" });
  },
};
