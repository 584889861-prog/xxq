> For the complete documentation index, see [llms.txt](https://docs.pentaho.com/llms.txt). Markdown versions of documentation pages are available by appending `.md` to page URLs; this page is available as [Markdown](https://docs.pentaho.com/pdia-try-pdia/archive-flattened-pages/pentaho-data-integration-workflows.md).

# Pentaho Data Integration workflows

Pentaho Data Integration is a robust extract, transform, and load (ETL) tool that you can use to integrate, manipulate, and visualize your data. You can use PDI to import, transform, and export data from multiple data sources, including flat files, relational databases, Hadoop, NoSQL databases, analytic databases, social media streams, and operational stores. You can also use PDI to clean and enrich the data, move data between databases, and to visualize your data.

### In this topic

* [Evaluate and learn PDI](#evaluate-and-learn-pdi)
* [Develop your PDI solution](#develop-your-pdi-solution)
* [Go Live for production - DI](#go-live-for-production---di)
* [Commonly used PDI steps and entries](#commonly-used-pdi-steps-and-entries)

### Evaluate and learn PDI

As you explore Pentaho Data Integration (PDI), you will be introduced to the major components, watch videos, work through hands-on examples, and read about the different features.

Review the documentation and contact Pentaho [sales support](https://www.pentaho.com/services) if you have questions.

#### PDI basics

This section familiarizes you with PDI and introduces you to basic terminology and concepts. Then, you learn how to start and configure Spoon and take a spin through the interface.

* Get a basic understanding of what PDI does.
* View a video that explains how PDI fits into the [Business Analytics Platform](http://www.youtube.com/watch?v=hCMtrLCsBuE).
* Read about Pentaho Data Integration architecture in the **Pentaho Data Integration** document.

#### Get acquainted with the PDI client

Spoon is the PDI design tool. In this section you will set up Spoon, take a tour of the Spoon interface, and learn about the different Spoon perspectives.

* Check out the [hardware and software requirements](/pdia-try-pdia/components-reference.md) for PDI.
* [Download trial version](http://www.pentaho.com/download) of the Pentaho Suite and install the software. (The platform includes PDI.)
* Learn how to install PDI only. See [Custom installation](/pdia-try-pdia/archive-flattened-pages-do-not-use/install-trial-legacy-child-pages/custom-installation.md) for details.
* Configure the Pentaho Server. Depending on your platform, see [Increase Pentaho Server memory limit for installations on Linux](https://github.com/pentaho/documentation/blob/main/PDIA/11.0/Get%20Started/Pentaho%20evaluation/Increase%20Pentaho%20Server%20memory%20limit%20for%20installations%20on%20Linux=GUID-EBDD031B-404B-4E8C-B48E-75AC258CDF52=3=en=.md) or [Increase Pentaho Server memory limit for installations on Windows](/pdia-try-pdia/archive-flattened-pages-do-not-use/install-trial-legacy-child-pages/increase-pentaho-server-memory-limit-for-installations-on-windows.md) for details.
* Start the Pentaho Server. Depending on your platform, see [Start and stop the Pentaho Server for configuration on Linux](https://github.com/pentaho/documentation/blob/main/PDIA/11.0/Get%20Started/Pentaho%20evaluation/Start%20and%20stop%20the%20Pentaho%20Server%20for%20configuration%20on%20Linux=GUID-2AF5899D-DD81-4F5E-B884-BA998F6DBC2A=1=en=.md) or [Start and stop the Pentaho Server for configuration on Windows](/pdia-try-pdia/archive-flattened-pages-do-not-use/install-trial-legacy-child-pages/start-and-stop-the-pentaho-server-for-configuration-on-windows.md) for details.
* Access the PDI client. See the **Pentaho Data Integration** document for details.
* Tour the PDI client perspectives. See the **Pentaho Data Integration** document for details.
* Read about terminology and basic concepts in the **Pentaho Data Integration** document.

#### Build transformations and jobs

Now that your environment is set up and you are familiar with the PDI client, you are ready to build transformations and jobs. Trying the following task may be helpful.

* Create a connection to the Pentaho Repository.
* Work through the exercise on [Creating a Transformation](/pdia-try-pdia/archive-flattened-pages/pdi-transformation-tutorial.md) that involves a flat file. Click through the links at the bottom of the page to complete the exercise.
* Create a job to execute the transformation.
* Schedule a job to execute the transformation at a later time.
* Review [commonly used steps and job entries](#commonly-used-pdi-steps-and-entries).

#### Explore Big Data and Streamlined Data Refinery

In this section, you will learn how to use transformation steps to connect to a variety of big data sources, including Hadoop, NoSQL, and analytical databases such as MongoDB. You can then try working through the detailed, step-by-step tutorials, and peruse the out-of-the-box steps that Spoon provides. Learn how to work with Streamlined Data Refinery. Then, you will have an opportunity to move beyond the basics and learn how to edit transformations and metadata models.

* Watch one of our [Big Data Videos](http://www.youtube.com/watch?v=vOMOFPMnXgk).
* Learn how to work with Streamlined Data Refinery. See **Pentaho Data Integration** for details.
* Learn how to auto model using the Build Model. See **Pentaho Data Integration** for details. job entry and how this feature intersects with Analyzer.
* Find out what big data steps are available out-of-the-box. See [Commonly used PDI steps and entries](#commonly-used-pdi-steps-and-entries) for details.
* Find out which Hadoop distributions are available and how to configure them. See [Pentaho, big data, and Hadoop](/pdia-try-pdia/pentaho-big-data-and-hadoop.md) for details.

  **Note:** You should already have a cluster set up to perform this task.
* Edit transformations and metadata models. See **Pentaho Data Integration** for details.
* Watch a video about how to use PDI to [blend Big Data](http://www.youtube.com/watch?v=JyypUdwySrQ).

#### About Kitchen, Pan, and Carte

Kitchen, Pan, and Carte are command line tools for executing transformations and jobs modeled in the PDI client.

* Use Pan and Kitchen command line tools to work with transformations and jobs
* Use Carte clusters to:
  * Run transformations and jobs on a Carte cluster.
  * Schedule jobs to run on a remote Carte server.
  * Start or stop Carte from the command line interface or a URL.
  * Run transformations and jobs from the repository on the Carte server

See the **Pentaho Data Integration** document for details on Kitchen, Pan, and Carte.

#### Learn more

Now that you have completed an initial evaluation of PDI, dig a little deeper. Find out how to:

* Use newer steps and entries, like Spark Submit. See the **Pentaho Data Integration** document for details.
* Read about how to turn a transformation into a data service. See the **Pentaho Data Integration** document for details.
* Use the ETL Metadata Injection step. See the **Pentaho Data Integration** document for details.
* Check out our **What's New** document.
* Create other Data Integration solutions. See the **Pentaho Data Integration** document for details.
* Administer PDI. See the administration documentation for details.
* Integrate with different security protocols, like Pentaho security, LDAP, MSAD, and Kerberos. See the administration documentation for details.
* Check out our developer center section in the administration documentation.

### Develop your PDI solution

This workflow helps you to set up and configure the DI development and test environments, then build, test, and tune your Pentaho DI solution prototype. This process is similar to the trial download evaluation experience, except that you will be completely configuring the Pentaho Server for data integration and working with your own ETL developers.

If you need extra help, Pentaho [professional services](https://www.pentaho.com/services) is available. The end result is to learn DI implementation best practices and deploy your DI solution to a production server. Most development and testing for DI occurs in Spoon.

Before you begin developing your DI solution, we recommend that you attend Pentaho [training classes](http://www.pentaho.com/service/training) to learn how to install and configure the Pentaho Server, as well as how to develop data models.

This section is grouped into parts that will guide you during the development of your DI solution. These parts are iterative and you might bounce between them during development. For example, as you tune a job, you might find that although you have built a solution that produces the right results, it takes a long time to run. You might need to rebuild and test a transformation to improve efficiency, and then retest it.

#### Design DI solution

Design helps you think critically about the problem you want to solve and possible solutions. Consider these questions as you gather your requirements and design the solution.

* **Output**

  What does the overall solution look like? What questions are posing and how do you want the answers formatted?
* **Data Sources**

  What type(s) of data sources are you querying? Where are they located? How much data do you need to process? Are you using big data? Are you using relational or non-relational data sources? Will you have a target data source? If so, where are they located?
* **Content/Processing**

  What data quality issues do you have? How is the input data mapped to the output data? Where do you want to process the content, in PDI or in the data source? What hardware will you include in your development environment? Will you need one or more quality assurance test environments or production environments?

Also, consider templates or standards, naming conventions, and other requirements of your end users if you have them. Consider how you will back up your data as well.

#### Set up a development environment

Setting up the environment includes installing and configuring PDI on development computers, configuring clustering if needed, and connecting to data sources. If you have one or more quality assurance environments, you will need to set those up also.

| Task                                    | Do This                                                                                                                                                                                                                                                                                                  | Objective                                                                                                                                            |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verify System Requirements              | <p>Consult the following references to verify requirements:- <a href="/spaces/Joh7icY0spTuXsorFO9q/pages/7x3KugN6PosghHtqJBYk">Components Reference</a></p><ul><li><a href="https://help.hitachivantara.com/Documentation/Pentaho/9.3/Setup/JDBC_drivers_reference">JDBC Drivers Reference</a></li></ul> | <ul><li>Acquire one or more servers that meet the requirements.</li><li>Obtain the correct drivers for your system.</li></ul>                        |
| Obtain Software and Install PDI         | <p>See the <strong>Install Pentaho Data Integration and Analytics</strong> document for following instructions:- Installing PDI</p><ul><li>Starting the Pentaho Server</li><li>Starting the PDI client (also known as Spoon)</li></ul>                                                                   | <ul><li>Get the software from your Sales Support representative.</li><li>Install the software.</li><li>Start the Pentaho Server and Spoon.</li></ul> |
| Install licenses for the Pentaho Server | See the **Administer Pentaho Data Integration and Analytics** document for instructions on installing licenses.                                                                                                                                                                                          | <ul><li>Add all acquired Pentaho licenses.</li></ul>                                                                                                 |
| Connect to the Pentaho Repository       | See the **Pentaho Data Integration** for instructions on connecting to the Pentaho Repository.                                                                                                                                                                                                           | <ul><li>Connect to the Pentaho Repository.</li></ul>                                                                                                 |
| Apply Advanced Security (if needed)     | See the **Administer Pentaho Data Integration and Analytics** document for details on Advanced Security.                                                                                                                                                                                                 | <ul><li>Determine whether you need to apply Advanced Security.</li></ul>                                                                             |

#### Build and test solution

During this step, you develop transformations, jobs, and models, then test what you have developed. You will tune the transformations, jobs, and models for optimal performance.

Development occurs in the PDI client design tool. The PDI client's streamlined design tightly couples the build and test activities so that you can easily perform them iteratively. The PDI client has perspectives to help you perform ETL and visualize data. The PDI client also provides a scheduling perspective that can be used to automate testing. Testing encompasses verifying the quality of transformations and jobs, reviewing visualizations, and debugging issues. One common method of testing is to include steps in a transformation or job that calculates hash totals, checksums, record counts, and so forth to determine whether data is being properly processed. You can also visualize your data in analyzer and report designer and review the results as you develop. This can not only help you find errors and issues with processing but can help you get a jump on user acceptance testing if you show these reports to your customers or business analysts to get early feedback.

One basic question is how you can determine the number of transformations and jobs needed, as well as the order in which they should be executed. A good rule of thumb is to create one transformation for each combination of source system and target tables. You can often identify combinations in your mapping documents. Once you have identified the number of transformations that you need, you can use the same process to determine that number of jobs that you need. When considering the order of execution for transformations and jobs, consider how referential integrity is enforced. Run target table transformations that have no dependencies first, then run transformations that depend on those tables, and so forth.

| Task                                     | Do This                                                                                                                    | Objective                                                                                                                                                                                         |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Understand the Basics                    | <ul><li>Read the overview of the PDI client process in the <strong>Pentaho Data Integration</strong> document.</li></ul>   | <ul><li>Review information about the process and perspectives.</li></ul>                                                                                                                          |
| Review most often used steps and entries | <ul><li>Review <a href="#commonly-used-pdi-steps-and-entries">commonly-used steps and entries</a>.</li></ul>               | <ul><li>Review available transformations and determine how you can use them for your solution.</li><li>Review job step references to identify which steps can be used in your solution.</li></ul> |
| Create and Run Transformations           | <ul><li>Create and run a transformation. See the <strong>Pentaho Data Integration</strong> document for details.</li></ul> | <ul><li>Identify the transformations needed for your job and implement them.</li><li>Save transformation.</li><li>Run transformations locally.</li></ul>                                          |
| Create and Run a Job                     | <ul><li>Create and run a job. See the <strong>Pentaho Data Integration</strong> document for details.</li></ul>            | <ul><li>Create a job.</li><li>Arrange transformations in a job so that they execute logically.</li><li>Run a job.</li></ul>                                                                       |

**Tune solution**

Fine tune transformations and jobs to optimize performance. This involves using various tools such as the DI Operation and Audit Mart to determine where bottlenecks or other performance issues occur, and addressing them.

| Task                                                                                 | Do This                                                                                                                                                                                                                                                                                             | Objective                                                                                                                     |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Review the Performance Tuning Checklist and Make Changes to Transformations and Jobs | <ul><li>Review tuning tips. See the <strong>Administer Pentaho Data Integration and Analytics</strong> document for tuning tips.</li></ul>                                                                                                                                                          | <ul><li>Get familiar with things that you can do to optimize performance.</li><li>Apply tuning tips as needed.</li></ul>      |
| Consider other performance tuning options                                            | <ul><li>Read about transactional databases. See the <strong>Pentaho Data Integration</strong> document for details on transactional databases.</li><li>Read about using logs. See the <strong>Administer Pentaho Data Integration and Analytics</strong> document for details on logging.</li></ul> | <ul><li>Learn how to apply transactional databases.</li><li>Learn how to use logs to tune transformations and jobs.</li></ul> |

#### Next steps

These resources will be helpful to you as you prepare to Go Live for Production:

* Prepare to [Go Live for Production - DI](#go-live-for-production---di).
* [Support Portal](https://support.pentaho.com/hc/en-us): check with Support for service packs.

### Go Live for production - DI

Go Live is the process by which you migrate a prototype to production. This process is divided into four parts:

* Setting up the production environment
* Deploying the solution
* Tuning the solution
* Scheduling the runs

#### Set up production environment

Setting up the environment includes installing the software on production computers, configuring clustering, and connecting to data sources. To set up the environment, install and configure the Pentaho Server, Spoon, and any plugins required. Then set up data sources and clusters.

| Task                                           | Do This                                                                                                                                                                                                                                                                                                                                                                                       | Objective                                                                                                                                                                          |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verify system requirements                     | <ul><li>Consult the <a href="/spaces/Joh7icY0spTuXsorFO9q/pages/7x3KugN6PosghHtqJBYk">Components Reference</a>.</li><li>Consult the <a href="https://help.hitachivantara.com/Documentation/Pentaho/9.3/Setup/JDBC_drivers_reference">JDBC Drivers Reference</a>.</li></ul>                                                                                                                    | <ul><li>Acquire one or more servers that meet the requirements.</li><li>Obtain the correct drivers for your system.</li></ul>                                                      |
| Obtain software and install the Pentaho Server | <ul><li>Download the Pentaho software.</li><li>Start the Pentaho Server. See <strong>Install Pentaho Data Integration and Analytics</strong> for details.</li><li>Start the PDI client. See <strong>Pentaho Data Integration</strong> for details.</li><li>Install the licenses (if necessary). See <strong>Administer Pentaho Data Integration and Analytics</strong> for details.</li></ul> | <ul><li>Get the software from your Sales Support representative.</li><li>Install the software.</li></ul>                                                                           |
| Change the Server Fully Qualified URL          | <ul><li>Change the ports and URLs. See <strong>Administer Pentaho Data Integration and Analytics</strong> for details.</li></ul>                                                                                                                                                                                                                                                              | <ul><li>Change the server's URL so that you do not have a conflict.</li></ul>                                                                                                      |
| Connect to the Pentaho Repository              | <ul><li>Create a connection to the Pentaho Repository. See <strong>Pentaho Data Integration</strong> for details.</li></ul>                                                                                                                                                                                                                                                                   | <ul><li>Connect to the Pentaho Repository.</li></ul>                                                                                                                               |
| Set up clusters                                | <ul><li>Optional: Set up clusters. See <strong>Pentaho Data Integration</strong> for details.</li></ul>                                                                                                                                                                                                                                                                                       | <ul><li>Become familiar with clustering.</li><li>Set up clusters, if they are needed in your environment.</li></ul>                                                                |
| Copy configuration files                       | Copy `shared.xml`, `repositories.xml`, `kettle.properties`, and JAR files from the development environment to the production environment.                                                                                                                                                                                                                                                     | <ul><li>System is set up and ready for production.</li></ul>                                                                                                                       |
| Logging and monitoring your server             | <ul><li>Review logging and monitoring operations. See <strong>Pentaho Data Integration</strong> for details.</li><li>Enable logging. See <strong>Administer Pentaho Data Integration and Analytics</strong> for details.</li><li>Monitor PDI and SNMP traps. See <strong>Administer Pentaho Data Integration and Analytics</strong> for details.</li></ul>                                    | <ul><li><p>Learn about the different ways to log and monitor Pentaho Server operations:</p><ul><li>Log through Spoon and Carte</li><li>Use SNMP traps with PDI</li></ul></li></ul> |

#### Deploy solution

Export solutions from the Pentaho Repository that is in the development or test environments, to the Pentaho Repository that is in the production environment.

| Task                                 | Do This                                                                                                                                                                 | Objective                                                                                                                                     |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Export and Import Pentaho Repository | <ul><li>See <strong>Export and Import Pentaho Repository Content</strong> in the <strong>Administer Pentaho Data Integration and Analytics</strong> document.</li></ul> | <ul><li>Export Pentaho Repository content from test environment</li><li>Import Pentaho Repository content to production environment</li></ul> |

#### Tune solution

Fine tune transformations and jobs to optimize performance. This involves using various tools such as the DI Operations and Audit Marts to determine where bottlenecks or other performance issues occur, and attempting to address them.

| Task                                                                                 | Do This                                                                                                                                                                                                                                                                                               | Objective                                                                                                                     |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Review the Performance Tuning Checklist and Make Changes to Transformations and Jobs | <ul><li>Consult the tuning tips. See the <strong>Administer Pentaho Data Integration and Analytics</strong> document for tuning tips.</li></ul>                                                                                                                                                       | <ul><li>Get familiar with things that you can do to optimize performance.</li><li>Apply tuning tips as needed.</li></ul>      |
| Consider other performance tuning options                                            | <ul><li>Learn about transactional databases. See the <strong>Pentaho Data Integration</strong> document for details on transactional databases.</li><li>Learn about using logs. See the <strong>Administer Pentaho Data Integration and Analytics</strong> document for details on logging.</li></ul> | <ul><li>Learn how to apply transactional databases.</li><li>Learn how to use logs to tune transformations and jobs.</li></ul> |

#### Schedule runs

Use the PDI client, Pan, or Kitchen to schedule executions of transformations and jobs.

| Task                                           | Do This                                                                                                                                                                                                                             | Objective                                                                   |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Schedule Transformations and Jobs From Spoon   | <ul><li>Schedule transformations and jobs. See the <strong>Pentaho Data Integration</strong> document for details.</li></ul>                                                                                                        | <ul><li>Schedule transformations and jobs</li></ul>                         |
| Command Line Scripting Through Pan and Kitchen | <ul><li>Learn about Pan's options. See the <strong>Pentaho Data Integration</strong> document for details.</li><li>Learn about Kitchen's options. See the <strong>Pentaho Data Integration</strong> document for details.</li></ul> | <ul><li>Use Pan and Kitchen to schedule transformations and jobs.</li></ul> |

#### Next steps

These resources will be helpful to you after your production server is live.

* Fine-tune Pentaho systems: Provides guidance on how to maintain and fine-tune your Pentaho Server. See the **Administer Pentaho Data Integration and Analytics** document for details.
* Pentaho [Training and Education](https://www.hitachivantara.com/en-us/services/training-certification.html)
* [Support Portal](https://support.pentaho.com/hc/en-us): Check with support for service packs.

### Commonly used PDI steps and entries

Although there are over 330 transformation steps and job entries, some steps and entries are used more often than others. If you are creating a transformation and job, but do not know where to begin, this list might be helpful to you.

#### Top ten transformation steps

PDI transformation steps are documented in Pentaho Data Integration.

* Text File Input
* Table Input
* Microsoft Excel Input
* Text File Output
* Table Output
* Microsoft Excel writer
* Select Values
* Filter Rows
* Group By
* Stream Lookup

#### Other commonly used transformation steps

PDI transformation steps are documented in Documentation

* INPUT: Generate Rows, Data Grid, Get Data from XML, CSV File Input, Fixed File Input
* OUTPUT: XML Output
* TRANSFORM: Split Fields, Calculator, Add Constants, Add Sequence, Replacing Strings, Split Fields, Sort Rows, String Operations, Strings Cut
* SCRIPTING: User Defined Java Class, Modified Java Script Value, User Defined Java Expression
* FLOW: Abort, Append Streams, Block this step until steps finish, Blocking Step, Detect Empty Stream, Dummy, ETL Metadata Injection, Filter Rows, Identify Last Row in a Stream, Java Filter, Job Executor, Prioritize Streams, Single Threader, Switch/Case, Transformation Executor
* LOOKUP
* JOINS: Join Rows, Merge Join
* JOB: Get Variables, Set Variables

#### Commonly used job entries

PDI job entries are documented in documentation.

* GENERAL: Start, Job, Transformation, Success
* UTILITY: Abort
* MAIL: Mail
* FILE MANAGEMENT: Add filenames to result, Compare folders, Convert file between Windows and Unix, Copy Files, Create a folder, Create file, Delete file, Delete filenames from result, Delete files, Delete folders, File Compare, HTTP, Move Files, Process result filenames, Unzip file, Wait for file, Write to file, Zip file
* UTILITIES: Write to log


---

# Agent Instructions
This documentation is published with GitBook. GitBook is the documentation platform designed so that both humans and AI agents can read, navigate, and reason over technical content effectively. Learn more at gitbook.com.

## Querying This Documentation
If you need additional information that is not directly available in this page, you can query the documentation dynamically by asking a question.

Perform an HTTP GET request on the current page URL with the `ask` query parameter, and the optional `goal` query parameter:

```
GET https://docs.pentaho.com/pdia-try-pdia/archive-flattened-pages/pentaho-data-integration-workflows.md?ask=<question>&goal=<endgoal>
```

`ask` is the immediate question: it should be specific, self-contained, and written in natural language.
`goal` is optional and describes the broader end goal you are ultimately trying to accomplish on behalf of the user. GitBook uses it to tailor the answer towards what is most useful for that goal.

The response will contain a direct answer to the question and relevant excerpts and sources from the documentation.

Use this mechanism when the answer is not explicitly present in the current page, you need clarification or additional context, or you want to retrieve related documentation sections.
