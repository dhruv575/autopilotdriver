**Kalshifier Technical Description**  
---

Dhruv Gupta 							      	        		   

**Project Proposal**

I am developing a project which allow us to create a Kalshifier daily newsletter called Kalshi Column. This is currently being done through a Python script that fetches various options for things, lets you choose them, lets you input some values, and then aggregates that information into an html template.

Our web app should allow for a smoother experience here, and allow for easy upload of new templates. 

**Proposed Technical Stack**

* **HuggingFace, Docker, Python backend:** We will have a HuggingFace space acting as our API.  
* **Google CLoud Storage:** For storing the template. API key and name at the bottom.  
* **Vercel:** The frontend will be deployed on Vercel  
* **React:** The frontend will be all react. The app has been created using npx create-react-app to begin with.

**Workflow**

When someone enters the page, there should be password protection (save in the .env). The password will be HarrisonCollegeHouse1314. 

When they enter, we should prompt them to run the Python script. Switch to a loading state. Once the data is achieved, we should switch to the active state which has a left section on the 1/3rd and a right section on the other 2/3rd. Both should be internally scrollable. On the left side, we should have essentially a menu for filling out our template. At the bottom, there should be a regenerate button which fills out the HTML template (which is on the right side with what we have filled out. The right side should be a true HTML rendering. 

On the top, we should be able to toggle raw viewer mode which lets us also see the raw HTML in half the space. We should also be able to copy the HTML, or upload a new HTML template. When we do, we should first have a check that ensures it is in the correct format (based on what we need for the information we are adding). Then, if it is, automatically download the previous template as previous\_template\_currentunix and replace the old template with the new one.  
**Backend Setup**

We have begun by creating a new react project. In the root of that, I have cloned in a huggingface space which is made with a docker blank template.

**Backend Development Steps**

These steps are to be followed by Cursor Agent running Claude 4 Sonnet. Each step should only be completed one at a time, and after each step is completed, the readme file should be updated accordingly. Do NOT go ahead at all and do not set up extra steps in advance

1. Make a copy of our current script. Edit it for our needs. Some of the data fetching will fail right now since I do not have the necessary credentials; please ensure that if it fails we have some placeholders that will be sent instead.  
2. Make a checker for new HTML templates  
3. Handle new HTML templates. These will come in from the frontend as zip folders containing a sub folder called fonts, sub called images, and a file called index.html  
4. Build out any other necessary functions

**Frontend Development Steps**

1. Create a file directory with images, components, data and pages. Create a global API variable that is set and can be edited for where the server is hosted  
2. Develop the main functionality

**Frontend Considerations**

1. We want this website to be heavily influenced by the aesthetics of Notion and Polymarket. Our team colors are \#1d2b3a and \#2b97d4. We should use matte colors, radial box shadows, and minimalistic aesthetics  
2. We should use a modern, data-focused design. The color palette centers on matte colors (\#1d2b3a and \#2b97d4) for hero sections, with a light gray background (\#f9fafb) and white cards. Typography uses the Inter font family with bold headings (700) and uppercase labels with letter spacing. The layout is card-based with rounded corners (8–16px), subtle shadows, and generous spacing. Interactive elements use smooth transitions (0.2s), hover transforms, and blue focus glows.  
3. The visual hierarchy emphasizes clarity: white cards on light backgrounds, clear section separation, and semantic color coding (green for correlated assets, red for inverse). The design is minimal and functional, with responsive grids, custom scrollbars, and loading animations. The overall aesthetic is clean and professional, prioritizing readability and usability.