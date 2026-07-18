> For the complete documentation index, see [llms.txt](https://docs.pentaho.com/llms.txt). Markdown versions of documentation pages are available by appending `.md` to page URLs; this page is available as [Markdown](https://docs.pentaho.com/pdia-data-integration/10.2-data-integration/schedule-perspective-in-the-pdi-client/schedule-a-transformation-or-job.md).

# Schedule a transformation or job

You can schedule transformations and jobs to run at specific times by performing the following steps:

1. Connect to the Pentaho Repository.
2. Open a job or transformation from the Pentaho Repository, then select **Action** > **Schedule**. The Schedule window appears.

   ![Schedule window](/files/bHEFpthhkwUQekPD6C8e)
3. In the **Start** section, either select **Now** to schedule a transformation or job to run immediately, or select **Date**, and then enter a date, time, and time zone to run it later.
4. In the **Repeat** section, either select **Run Once** to run the transformation or job once or select **Seconds**, **Minutes**, **Weekly**, **Hourly**, **Monthly**, or **Yearly** to run it at regular intervals.
5. In the **End** section, either select **No end** to indicate that the schedule will never expire, or select **Date** to enter a schedule expiration date.
6. To run the scheduled transformation or job in safe mode, select the **Enable Safe Mode** checkbox.

   Safe mode checks every row that passes through the stream to ensure that all layouts are the same as the first row. If the layout differs, an error is generated and reported.
7. Select the **Log Level**.

   Logging levels are addressed in detail in the [Logging levels](/pdia-data-integration/10.2-data-integration/data-integration-perspective-in-the-pdi-client/logging-and-performance-monitoring/logging-levels.md) article.
8. If you have specified parameters, variables, or arguments in a transformation or job, they appear in the bottom part of the window. Adjust values as needed.
9. When done, click **OK**.

   **Note:** If you want to access a Google Drive via your scheduled transformation, copy the **StoredCredential** token into the `pentaho-server/pentaho-solutions/system/kettle/plugins/pentaho-googledrive-vfs/credentials` directory on your Pentaho Server. See [Access to a Google Drive](/pdia-data-integration/10.2-data-integration/data-integration-perspective-in-the-pdi-client/virtual-file-system-browser/vfs-browser-connecting-to-virtual-file-systems/access-to-a-google-drive.md) for information on how to obtain a **StoredCredential** token.


---

# Agent Instructions
This documentation is published with GitBook. GitBook is the documentation platform designed so that both humans and AI agents can read, navigate, and reason over technical content effectively. Learn more at gitbook.com.

## Querying This Documentation
If you need additional information that is not directly available in this page, you can query the documentation dynamically by asking a question.

Perform an HTTP GET request on the current page URL with the `ask` query parameter, and the optional `goal` query parameter:

```
GET https://docs.pentaho.com/pdia-data-integration/10.2-data-integration/schedule-perspective-in-the-pdi-client/schedule-a-transformation-or-job.md?ask=<question>&goal=<endgoal>
```

`ask` is the immediate question: it should be specific, self-contained, and written in natural language.
`goal` is optional and describes the broader end goal you are ultimately trying to accomplish on behalf of the user. GitBook uses it to tailor the answer towards what is most useful for that goal.

The response will contain a direct answer to the question and relevant excerpts and sources from the documentation.

Use this mechanism when the answer is not explicitly present in the current page, you need clarification or additional context, or you want to retrieve related documentation sections.
