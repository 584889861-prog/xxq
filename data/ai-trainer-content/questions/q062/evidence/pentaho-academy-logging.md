> For the complete documentation index, see [llms.txt](https://academy.pentaho.com/llms.txt). Markdown versions of documentation pages are available by appending `.md` to page URLs; this page is available as [Markdown](https://academy.pentaho.com/pentaho-data-integration/data-integration/enterprise-solution/logging/logging.md).

# Logging

{% hint style="info" %}
PDI is configured to provide helpful log messages to help provide understanding in how a job or transformation is running. Logging can be configured to provide minimal logging information, just to know whether a job or transformation failed or was successful, or detailed in providing errors or w arnings such as network issues or mis-configurations.

• **Nothing:** Don't show any output

• **Error**: Only show errors

• **Minimal**: Only use minimal logging

• **Basic**: This is the default basic logging level

• **Detailed**: Give detailed logging output

• **Debug**: For debugging purposes, very detailed output.

• **Row level**: Logging at a row level, this can generate a lot of data.

When executing a job or transformation from within the Spoon development environment, a "Logging" tab is available, showing any log messages that have been generated. Any error messages are shown with red text, to easily identify the cause of any errors in the file.
{% endhint %}

{% hint style="info" %}
In this guided demonstration, you will:

• Create Logging Database Tables in PostgreSQL hibernate database.

• Configure kettle.properties file for logging

• Examine Logging tables
{% endhint %}

{% tabs %}
{% tab title="1. Logging Tables" %}
{% hint style="info" %}
For this demonstration, you will require pgAdmin 4 (or any database management tool) to create the required schema and database tables in PostgreSQL.
{% endhint %}

{% hint style="warning" %}
Ensure that the Pentaho server is up and running ..!
{% endhint %}

1. Create a connection to the hibernate database:

<figure><img src="/files/CN5FJczFFDoUTTWBB1yo" alt="" width="563"><figcaption></figcaption></figure>

<table data-header-hidden><thead><tr><th width="206"></th><th></th></tr></thead><tbody><tr><td>Username</td><td>hibuser</td></tr><tr><td>Password</td><td>password</td></tr></tbody></table>

2. Test the connection.
3. Expand the hibernate database -> Schemas -> pentaho\_dilogs -> Tables:

<figure><img src="/files/qVxFinbZc9RVrw91LsQJ" alt="" width="375"><figcaption><p>pentaho_dilogs</p></figcaption></figure>

{% hint style="success" %}
The script has already been executed and the logging tables created ..

The scripts for the supported databases are located at:

/home/pentaho/Pentaho/server/pentaho-server/\[database folder]
{% endhint %}
{% endtab %}

{% tab title="2. kettle.properties" %}
{% hint style="info" %}
To enable logging you will need to edit the kettle.properties file to include the 'logging ' variables.
{% endhint %}

1. Open the kettle.properies file in a text editor.

```bash
cd
cd ~/.kettle
sudo nano kettle.properties
```

{% hint style="info" %}
There are 3 properties to set (added in PDI 10+):

• name of table

• name of database connection

• name of database schema
{% endhint %}

```properties
KETTLE_CHANNEL_LOG_TABLE=channel_logs
KETTLE_CHANNEL_LOG_DB=live_logging_info
KETTLE_CHANNEL_LOG_SCHEMA=pentaho_dilogs

KETTLE_METRICS_LOG_TABLE=metrics_logs
KETTLE_METRICS_LOG_DB=live_logging_info
KETTLE_METRICS_LOG_SCHEMA=pentaho_dilogs

KETTLE_TRANS_LOG_TABLE=trans_logs
KETTLE_TRANS_LOG_DB=live_logging_info
KETTLE_TRANS_LOG_SCHEMA=pentaho_dilogs

KETTLE_JOBENTRY_LOG_TABLE=jobentry_logs
KETTLE_JOBENTRY_LOG_DB=live_logging_info
KETTLE_JOBENTRY_LOG_SCHEMA=pentaho_dilogs

KETTLE_JOB_LOG_TABLE=job_logs
KETTLE_JOB_LOG_DB=live_logging_info
KETTLE_JOB_LOG_SCHEMA=pentaho_dilogs

KETTLE_STEP_LOG_TABLE=step_logs
KETTLE_STEP_LOG_DB=live_logging_info
KETTLE_STEP_LOG_SCHEMA=pentaho_dilogs

KETTLE_TRANS_PERFORMANCE_LOG_TABLE=transperf_logs
KETTLE_TRANS_PERFORMANCE_LOG_DB=live_logging_info
KETTLE_TRANS_PERFORMANCE_LOG_SCHEMA=pentaho_dilogs
```

2. Save and reboot.

{% hint style="warning" %}
No need to reboot if you're using Pentaho 10.0 +. The logging variables have already been added to the kettle.prperties file.
{% endhint %}
{% endtab %}

{% tab title="3. RUN" %}
{% hint style="info" %}
Ensure you have the Pentaho server up and running ..!!

This demonstration just gets you up and running with logging your Jobs and transformations to a bunch of loging tables. Its tricky to get any useful info out of these tables without resorting to some complex SQL querries.

Luckily .. Pentaho came up with Operations Mart. This is a centralized data mart that enables you to query the tables and display the info in dashboards as charts and reports.
{% endhint %}

1. In PDI open the tr\_hello\_world.ktr

<figure><img src="/files/2J0u6BnpOH2AP9PTBlbi" alt="" width="476"><figcaption><p>hello_world.ktr</p></figcaption></figure>

{% hint style="info" %}
Now we need to define a connection to the Pentaho Repository.
{% endhint %}

<figure><img src="/files/EZM2omN5tNGRDVS4Q8cN" alt="" width="391"><figcaption></figcaption></figure>

2. Click on the 'Connect'button located in the top right corner.
3. Click on Add.
4. Select Pentaho Repository (Recommended)

<figure><img src="/files/AX2yh7rypOZSvRza6wZC" alt="" width="215"><figcaption><p>Repository options</p></figcaption></figure>

5. Enter the following details.

<figure><img src="/files/cg85dfJE4UIIjfRtwgzz" alt="" width="375"><figcaption><p>Repository Manager</p></figcaption></figure>

6. Save and Close
7. Connect to: 'Pentaho' Repository with the following credentials:

<figure><img src="/files/1VR9E8inWBTTuBFbB9cc" alt="" width="375"><figcaption><p>Login to Pentaho Repository</p></figcaption></figure>

8. Once connected, don't close open transformation.
9. Save the tr\_hello\_world.ktr to Public -> folder. You will need to create the folder.

<figure><img src="/files/RCgR9W2VbXIAnT3pJItP" alt=""><figcaption><p>Save to Pentaho Repository</p></figcaption></figure>

10. Execute the transformation.
11. In DBeaver: open and view the data in the trans\_log table.

<figure><img src="/files/ZslhJLwZaEYipHBEVShm" alt=""><figcaption><p>View trans_log</p></figcaption></figure>
{% endtab %}
{% endtabs %}


---

# Agent Instructions
This documentation is published with GitBook. GitBook is the documentation platform designed so that both humans and AI agents can read, navigate, and reason over technical content effectively. Learn more at gitbook.com.

## Querying This Documentation
If you need additional information that is not directly available in this page, you can query the documentation dynamically by asking a question.

Perform an HTTP GET request on the current page URL with the `ask` query parameter, and the optional `goal` query parameter:

```
GET https://academy.pentaho.com/pentaho-data-integration/data-integration/enterprise-solution/logging/logging.md?ask=<question>&goal=<endgoal>
```

`ask` is the immediate question: it should be specific, self-contained, and written in natural language.
`goal` is optional and describes the broader end goal you are ultimately trying to accomplish on behalf of the user. GitBook uses it to tailor the answer towards what is most useful for that goal.

The response will contain a direct answer to the question and relevant excerpts and sources from the documentation.

Use this mechanism when the answer is not explicitly present in the current page, you need clarification or additional context, or you want to retrieve related documentation sections.
