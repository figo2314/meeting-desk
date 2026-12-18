// Entirely fictional examples. Never ship meeting files or live building data.
const examples = [
  [101, 'Lobby lighting schedule', 'In progress', '2026-12-18', 'Confirm the weekend schedule with Operations before the next trial.', [
    [15, 'Weekday trial passed in all three lobby zones. Weekend hours still need confirmation.'],
    [8, 'The controls team loaded the revised schedule in the test environment.'],
    [1, 'Operations requested separate weekday and weekend schedules.']]],
  [102, 'Air quality sensor checks', 'Pending', '2026-12-17', 'Confirm the calibration date with the supplier.', [
    [15, 'Waiting for a calibration window for the two remaining sensors.'],
    [8, 'Checked four of the six sensors in the training room.']]],
  [103, 'Monthly energy report', 'In progress', '2026-12-21', 'Review the new summary page with the operations lead.', [
    [15, 'The draft now separates estimated readings from measured values.'],
    [8, 'The first sample report is ready for review.']]],
  [104, 'Floor plan annotations', 'Pending', '', 'Send the marked-up drawing to the design team.', [
    [15, 'The team identified three room labels that need updating.']]],
  [105, 'Plant room temperature trend', 'In progress', '2026-12-22', 'Compare weekday and weekend profiles.', [
    [15, 'Seven days of readings are available for comparison.'], [1, 'Set up a two-week review period.']]],
  [106, 'Workshop handover checklist', 'Pending', '2026-12-23', 'Nominate a reviewer for the draft checklist.', [
    [8, 'The maintenance team drafted the first checklist.']]],
  [107, 'Training room display', 'Pending', '', 'Request a revised layout for the wall display.', [
    [8, 'The layout needs larger text for the back row.']]],
  [108, 'Meeting room occupancy trial', 'In progress', '2026-12-24', 'Gather feedback from the trial group.', [
    [8, 'The first week of the trial is complete.']]],
  [109, 'Equipment label review', 'Done', '', '', [[15, 'Operations accepted the revised labels.'],[1, 'Update labels on the sample panel.']]],
  [110, 'Training calendar', 'Done', '', '', [[8, 'Both training dates were confirmed.']]],
  [111, 'Weekly report layout', 'Done', '', '', [[8, 'The review team approved the one-page layout.']]],
  [112, 'Handover folder index', 'Done', '', '', [[1, 'Reviewed the index with both teams.']]]
]
export const sample = {
  kind:'meeting-desk/1',
  issues:examples.map(([no,title,status,due,action,rows])=>({
    id:'sample-'+no, no,title,published:'2026-12-'+String(rows.at(-1)[0]).padStart(2,'0'),owner:'—',status,due,action, group:[107,108,112].includes(no)?'A&A':'General',
    events:rows.map(([day,text],i)=>({
      id:'sample-'+no+'-'+day, date:'2026-12-'+String(day).padStart(2,'0'),
      type:'update',text,by:'Meeting',meeting:'review-'+day,action:i===0?action:'',status:i===0?status:''
    }))
  })),
  meetings:[15,8,1].map((day,i)=>({id:'review-'+day, date:'2026-12-'+String(day).padStart(2,'0'), title:['Weekly coordination meeting','Project progress review','Operations meeting'][i]}))
}
