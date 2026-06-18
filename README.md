# Randoist
<img width="551" height="982" alt="image" src="https://github.com/user-attachments/assets/c2abc251-677f-4aca-bc28-b848f413b0c0" />

Randoist is a small browser app for picking a random Todoist task from tasks that are overdue or due today.

It only rolls all-day tasks, so scheduled tasks with a specific time are ignored. After you roll a task, you can start a timer; when the timer starts, the app creates a scheduled Todoist check-in task with an explicit Todoist reminder for the timer's ask time. Moving the check-in task's time in Todoist moves the active Randoist timer and reminder. Checking off that Todoist check-in task completes the original task the next time Randoist sees it. When the timer ends, the app asks if the original task is done and can auto-complete it in Todoist if there is no response.

## Features

- Loads Todoist tasks due today or overdue
- Filters to all-day, open tasks
- Picks one task at random
- Starts a follow-up timer for the selected task
- Creates a scheduled Todoist check-in task with an explicit reminder when a timer starts
- Moves the active timer when the Todoist check-in task is rescheduled
- Treats completing the Todoist check-in task as completing the original task
- Can complete the task through the Todoist API
- Includes basic PWA files for installable use
- Runs as a static site with no build step

## Run Locally

```sh
python3 -m http.server 4173
```

Open:

```text
http://localhost:4173
```

Paste a Todoist personal API token into the app to load your tasks. The token is stored only in this browser's `localStorage` if you save it.

## Docker

```sh
docker build -t randoist .
docker run --rm -p 4173:8080 randoist
```

Open:

```text
http://localhost:4173
```

## Todoist

The app uses the Todoist REST API to:

- fetch tasks matching `today | overdue`
- create and reschedule a timed check-in task when a timer starts or is extended
- create and reschedule an explicit reminder for the check-in task through the Todoist Sync API
- poll the timed check-in task while Randoist is open to detect completion or due-time changes
- close a selected task when you complete it

For public or shared deployments, do not ask users to paste personal tokens into a shared static page. Use Todoist OAuth or keep this as a local/private tool.

## Notes

The page needs to stay open for timers, Todoist check-in polling, and auto-completion to run immediately. If Randoist is closed, Todoist can still show the scheduled check-in task, and Randoist will process a completed check-in task when the app is opened again. PWA install support is included.
