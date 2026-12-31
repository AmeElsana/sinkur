import { pgTable,uuid,text,timestamp,jsonb,integer,uniqueIndex,index } from "drizzle-orm/pg-core";
import { tenants } from "./tenancy.js";
import { jobs } from "./job.js";
type Contact={email:string;name:string};
export const mailboxMessages=pgTable("mailbox_messages",{
 id:uuid("id").primaryKey().defaultRandom(),
 tenantId:uuid("tenant_id").notNull().references(()=>tenants.id,{onDelete:"cascade"}),
 mailboxAddress:text("mailbox_address").notNull(),mailKey:text("mail_key").notNull(),
 messageId:text("message_id"),threadRefs:jsonb("thread_refs").$type<string[]>().notNull().default([]),
 subject:text("subject").notNull(),senderEmail:text("sender_email"),senderName:text("sender_name"),
 recipients:jsonb("recipients").$type<Contact[]>().notNull().default([]),
 sentAt:timestamp("sent_at",{withTimezone:true}),body:text("body").notNull(),
 sourceFolder:text("source_folder").notNull(),attachmentNames:jsonb("attachment_names").$type<string[]>().notNull().default([]),
 accountId:uuid("account_id"),duplicateOfId:uuid("duplicate_of_id"),
 publishedJobId:uuid("published_job_id").references(()=>jobs.id,{onDelete:"set null"}),
 importedAt:timestamp("imported_at",{withTimezone:true}).notNull().defaultNow()
},t=>[uniqueIndex("mailbox_message_key_unique").on(t.tenantId,t.mailboxAddress,t.mailKey),index("mailbox_message_account_idx").on(t.tenantId,t.mailboxAddress)]);
export const mailboxScanRuns=pgTable("mailbox_scan_runs",{
 id:uuid("id").primaryKey().defaultRandom(),tenantId:uuid("tenant_id").notNull().references(()=>tenants.id,{onDelete:"cascade"}),
 mailboxAddress:text("mailbox_address").notNull(),status:text("status").notNull(),currentFolder:text("current_folder"),
 foldersTotal:integer("folders_total").notNull().default(0),foldersDone:integer("folders_done").notNull().default(0),
 scanned:integer("scanned").notNull().default(0),added:integer("added").notNull().default(0),duplicates:integer("duplicates").notNull().default(0),skipped:integer("skipped").notNull().default(0),
 errors:jsonb("errors").$type<string[]>().notNull().default([]),createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),updatedAt:timestamp("updated_at",{withTimezone:true}).notNull().defaultNow()
});
