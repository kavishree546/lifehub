const test = require('node:test');
const assert = require('node:assert/strict');
const AlertsService = require('../services/alerts');

test('alerts for missing core documents', () => {
  const documents = [
    { category: 'Aadhaar', name: 'My Aadhaar' }
  ];
  const reminders = [];

  const alerts = AlertsService.generate(documents, reminders);

  // Should flag missing PAN, Passport, Driving Licence
  const missingAlerts = alerts.filter(a => a.id.startsWith('missing-'));
  assert.equal(missingAlerts.length, 3);
  assert.ok(missingAlerts.some(a => a.message.includes('PAN')));
  assert.ok(missingAlerts.some(a => a.message.includes('Passport')));
  assert.ok(missingAlerts.some(a => a.message.includes('Driving Licence')));
});

test('alerts for insurance missing nominee', () => {
  const documents = [
    { 
      _id: 'doc123',
      category: 'Insurance Policy', 
      name: 'Life Insurance Plan',
      processingStatus: 'completed',
      extractedData: {
        'Policy Number': 'POL-9988',
        'Nominee': 'N/A' // Missing nominee!
      }
    }
  ];
  const reminders = [];

  const alerts = AlertsService.generate(documents, reminders);

  const nomineeAlert = alerts.find(a => a.id === 'nominee-doc123');
  assert.ok(nomineeAlert);
  assert.equal(nomineeAlert.message, 'Insurance nominee information is missing for "Life Insurance Plan"');
  assert.equal(nomineeAlert.priority, 'High');
});

test('alerts for conflicting Date of Birth across files', () => {
  const documents = [
    { 
      _id: 'doc1',
      name: 'Passport Card',
      category: 'Passport',
      processingStatus: 'completed',
      extractedData: {
        'Passport Number': 'L-12345',
        'Date of Birth': '1995-05-12'
      }
    },
    { 
      _id: 'doc2',
      name: 'Driving License Card',
      category: 'Driving Licence',
      processingStatus: 'completed',
      extractedData: {
        'Licence Number': 'DL-8877',
        'DOB': '1995-05-15' // Different date of birth! Conflict!
      }
    }
  ];
  const reminders = [];

  const alerts = AlertsService.generate(documents, reminders);

  const conflictAlert = alerts.find(a => a.id.startsWith('conflict-dob-'));
  assert.ok(conflictAlert);
  assert.ok(conflictAlert.message.includes('Conflicting Date of Birth found'));
  assert.equal(conflictAlert.priority, 'High');
});
